import { ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { randomUUID } from 'crypto';
import {
    BasePlayer,
    Config,
    PlayStatusData,
    PlayerType,
    EventType,
    PlayErrorData,
    PlayExitData,
    PlayItem // <-- Add PlayItem to the import list
} from '../types';
import { PlayerFactory } from '../factory';
import log from '../../logger';
import NodeMpv, { TimePosition } from 'node-mpv-2';
import type { GamepadAction } from '../../gamepad-native/actions';
import { PlayerThumbnailCache } from '../thumbnailCache';

function displayTitle(value: string): string {
    return typeof value === 'string' ? value.replace(/[\r\n]+/g, ' ').trim() : '';
}

interface PlayerPresentation {
    instance: NodeMpv;
    items: PlayItem[];
    thumbnails: PlayerThumbnailCache;
    stopped: boolean;
    publishing: boolean;
    dirty: boolean;
}

export class MpvPlayer extends BasePlayer {
    private mpvInstance: NodeMpv | null = null;
    // 节流调用
    private lastProgressTime: number = 0;
    private throttleInterval: number = 15000; // 15秒间隔（毫秒）
    // 播放列表相关
    private playlistItems: PlayItem[] = [];
    private playlistFilePath: string = '';
    private presentation: PlayerPresentation | null = null;

    constructor(config: Config) {
        super(config);
    }

    /**
     * 播放媒体列表
     */
    async playList(infos: PlayItem[], pos: number, args?: string[]): Promise<boolean> {
        try {
            // 构建 MPV 参数
            const mpvArgs: string[] = [];

            // 添加请求头
            const headerArgs: string[] = [];
            for (const [key, value] of Object.entries(this.config.headers)) {
                headerArgs.push(`${key}: ${value}`);
            }
            if (headerArgs.length > 0) {
                mpvArgs.push(`--http-header-fields=${headerArgs.join(',')}`);
            }

            // 添加其他参数
            mpvArgs.push(
                ...this.config.extraArgs,
                ...args || []
            );

            const socketId = `fntv-gamepad-${process.pid}-${randomUUID()}`;
            const mpvOptions = {
                debug: this.config.debug,
                binary: this.config.playerPath.length > 0 ? this.config.playerPath : undefined,
                socket: process.platform === 'win32'
                    ? `\\\\.\\pipe\\${socketId}`
                    : path.join(os.tmpdir(), `${socketId}.sock`),
            };

            this.mpvInstance = new NodeMpv(mpvOptions, mpvArgs);

            // 设置事件监听器
            this.setupEventListeners();

            // 启动 MPV 并加载媒体
            await this.mpvInstance.start()

            await this.initializePresentation(this.mpvInstance, infos);

            // 将所有的infos按顺序加入播放列表，并且播放第pos个视频
            await this.loadPlaylistItems(infos, pos);
            this.requestPresentationImages(infos.slice(Math.max(0, pos), pos + 6));

            if (this.config.debug) {
                log.debug('MPV 实例启动成功');
            }

            return true;

        } catch (error: any) {
            this.clearPresentation();
            const failedInstance = this.mpvInstance;
            this.mpvInstance = null;
            failedInstance?.quit().catch(() => undefined);
            log.error('MPV 初始化失败:', error);
            const errorEvent: PlayErrorData = {
                message: error.message || error.toString()
            };
            this.emitEvent(EventType.ERROR, errorEvent);
            return false;
        }
    }

    private async initializePresentation(instance: NodeMpv, items: PlayItem[]): Promise<void> {
        this.clearPresentation();
        let presentation: PlayerPresentation;
        const thumbnails = new PlayerThumbnailCache({
            playerPath: this.config.playerPath || 'mpv',
            loadImage: (imagePath, signal) => this.getFnApi().getThumbnail(imagePath, signal),
            onReady: () => { void this.publishPresentation(presentation); },
        });
        presentation = { instance, items, thumbnails, stopped: false, publishing: false, dirty: false };
        this.presentation = presentation;
        const dispose = () => {
            presentation.stopped = true;
            thumbnails.dispose();
            if (this.presentation === presentation) this.presentation = null;
        };
        const child = (instance as NodeMpv & { mpvPlayer?: ChildProcess }).mpvPlayer;
        if (child) child.once('exit', dispose);
        else instance.once('quit', dispose);
        instance.once('crashed', dispose);
        try {
            await instance.observeProperty('user-data/fntv-gamepad-window');
        } catch {
            log.warn('选集图片窗口观察暂不可用');
        }
        await this.publishPresentation(presentation);
    }

    private async publishPresentation(presentation = this.presentation): Promise<void> {
        if (!presentation || presentation.stopped || this.presentation !== presentation
            || this.mpvInstance !== presentation.instance) return;
        presentation.dirty = true;
        if (presentation.publishing) return;
        presentation.publishing = true;
        try {
            while (presentation.dirty && !presentation.stopped && this.presentation === presentation) {
                presentation.dirty = false;
                const items = presentation.items.map(item => ({
                    itemGuid: item.itemGuid,
                    seriesTitle: displayTitle(item.tvTitle),
                    parentTitle: displayTitle(item.parentTitle || ''),
                    title: displayTitle(item.title),
                    seasonNumber: item.seasonNumber,
                    episodeNumber: item.episodeNumber,
                    duration: Number.isFinite(item.duration) ? item.duration : 0,
                    progress: Math.max(0, item.ts > 0 ? item.ts : item.watchedTs || 0),
                    thumbnail: item.posterPath ? presentation.thumbnails.get(item.posterPath) : undefined,
                }));
                await presentation.instance.setProperty('user-data/fntv-gamepad-media', { items });
            }
        } catch {
            if (!presentation.stopped && this.presentation === presentation) {
                log.warn('选集展示信息暂未更新，后续打开控制栏时重试');
            }
        } finally {
            presentation.publishing = false;
        }
    }

    private requestPresentationImages(items: PlayItem[]): void {
        const presentation = this.presentation;
        if (!presentation || presentation.stopped) return;
        const paths = items.map(item => item.posterPath).filter((value): value is string => Boolean(value));
        presentation.thumbnails.request([...new Set(paths)]);
    }

    private handlePresentationWindow(value: unknown): void {
        const presentation = this.presentation;
        if (!presentation || !value || typeof value !== 'object') return;
        const window = value as { itemGuids?: unknown; selectedGuid?: unknown; visible?: boolean };
        if (window.visible === true && Array.isArray(window.itemGuids)) {
            const guids = window.itemGuids.filter((guid): guid is string => typeof guid === 'string');
            const selected = presentation.items.findIndex(item => item.itemGuid === window.selectedGuid);
            const neighbors = selected >= 0 ? presentation.items.slice(Math.max(0, selected - 2), selected + 7) : [];
            const visible = guids.map(guid => presentation.items.find(item => item.itemGuid === guid))
                .filter((item): item is PlayItem => Boolean(item));
            this.requestPresentationImages([...visible, ...neighbors]);
        }
        void this.publishPresentation(presentation);
    }

    private clearPresentation(): void {
        if (!this.presentation) return;
        this.presentation.stopped = true;
        this.presentation.thumbnails.cancel();
        this.presentation = null;
    }

    /**
     * 生成并加载播放列表文件
     */
    private async loadPlaylistItems(infos: PlayItem[], pos: number): Promise<void> {
        if (!this.mpvInstance || infos.length === 0) {
            throw new Error('MPV实例未启动或播放列表为空');
        }

        try {
            // 保存播放列表信息
            this.playlistItems = infos;

            // 生成 M3U8 播放列表文件
            const playlistContent = this.generateM3U8Playlist(infos);
            this.playlistFilePath = path.join(os.tmpdir(), `mpv_playlist_${Date.now()}.m3u8`);

            await fs.promises.writeFile(this.playlistFilePath, playlistContent, 'utf-8');

            if (this.config.debug) {
                log.debug(`生成播放列表文件: ${this.playlistFilePath}`);
                log.debug(`播放列表已生成，共 ${infos.length} 项`);
            }

            // 加载播放列表文件
            await this.mpvInstance.loadPlaylist(this.playlistFilePath, 'replace');

            // 跳转到指定位置
            if (pos > 0) {
                // 更新全局状态
                this.updateCurrentItemStatus(pos);
                // 这个函数如果await的话有可能会卡死，有点坑
                this.mpvInstance.jump(pos);
                if (this.config.debug) {
                    log.debug(`跳转到播放列表位置: ${pos} (${infos[pos].title})`);
                }
            }

            if (this.config.debug) {
                log.debug(`播放列表加载完成，当前播放: ${infos[pos].title}`);
            }
        } catch (error: any) {
            log.error('加载播放列表失败:', error);
            throw error;
        }
    }

    /**
     * 获取视频标题
     */
    private getTitle(info: PlayItem): string {
        const title = displayTitle(info.title);
        const series = displayTitle(info.tvTitle);
        const hasEpisode = Number.isInteger(info.episodeNumber) && info.episodeNumber >= 0;
        if (!series && !(hasEpisode && info.episodeNumber > 0)) return title || '视频';

        const season = Number.isInteger(info.seasonNumber) && info.seasonNumber >= 0
            ? `第${info.seasonNumber}季` : '';
        const episode = hasEpisode ? `第${info.episodeNumber}集` : '';
        const episodeTitle = title !== series && title !== episode ? title : '';
        return [series, [season, episode].filter(Boolean).join(' '), episodeTitle].filter(Boolean).join(' · ') || '视频';
    }

    private getPlaylistTitle(info: PlayItem, index: number): string {
        const title = displayTitle(info.title);
        const series = displayTitle(info.tvTitle);
        const hasEpisode = Number.isInteger(info.episodeNumber) && info.episodeNumber >= 0;
        if (hasEpisode && (series || info.episodeNumber > 0)) {
            const episode = `第${info.episodeNumber}集`;
            const episodeTitle = title !== series && title !== episode ? title : '';
            return [episode, episodeTitle].filter(Boolean).join(' · ');
        }
        return title || `视频 ${index + 1}`;
    }

    /**
     * 生成 M3U8 播放列表内容
     */
    private generateM3U8Playlist(infos: PlayItem[]): string {
        let content = '#EXTM3U\n';

        for (let i = 0; i < infos.length; i++) {
            const item = infos[i];
            const title = this.getPlaylistTitle(item, i);

            // 使用实际时长，如果没有则使用 -1
            const duration = item.duration || -1;

            // 添加扩展信息，包含播放进度
            content += `#EXTINF:${duration},${title}\n`;
            content += `${item.playLink}\n`;
        }

        return content;
    }

    /**
     * 更新当前播放项状态
     */
    private updateCurrentItemStatus(index: number): void {
        if (index >= 0 && index < this.playlistItems.length) {
            const currentItem = this.playlistItems[index];

            let st = this.getStatus();
            st.itemGuid = currentItem.itemGuid;
            st.ts = currentItem.ts;
            st.duration = currentItem.duration;
            st.percentage = currentItem.duration > 0 ? Math.floor((currentItem.ts / currentItem.duration) * 100) : 0;
            this.updateGlobalStatus(st);
        }
    }

    /**
     * 保存当前播放项状态
     * @param status 播放状态数据
     * @param itemGuid 当前播放项 GUID
     */
    private saveCurrentItemStatus(status: PlayStatusData): void {
        const item = this.playlistItems.find(i => i.itemGuid === status.itemGuid);
        if (item) {
            item.ts = status.ts;
        }
    }

    /**
     * 设置事件监听器
     */
    private setupEventListeners(): void {
        if (!this.mpvInstance) return;
        const instance = this.mpvInstance;

        // 开始进度监控
        this.startProgressMonitoring();

        // 监听播放结束事件
        this.mpvInstance.on('stopped', () => {
            // this.handleExit(0);
            log.info('MPV 播放结束');
        });

        // 监听错误事件
        this.mpvInstance.on('crashed', () => {
            if (this.mpvInstance !== instance) return;
            log.error('MPV 播放器崩溃');
            const errorEvent: PlayErrorData = {
                message: 'MPV 播放器崩溃'
            };
            this.emitEvent(EventType.ERROR, errorEvent);
            this.handleExit(1);
        });

        // 监听退出事件
        this.mpvInstance.on('quit', () => {
            if (this.mpvInstance !== instance) return;
            this.handleExit(0);
        });

        // 监听状态变化
        this.mpvInstance.on('status', (status: any) => {
            if (this.mpvInstance !== instance) return;
            if (status.property === 'user-data/fntv-gamepad-window') {
                this.handlePresentationWindow(status.value);
                return;
            }
            if (this.config.debug) {
                log.debug('MPV 状态变化:', status);
            }

            if (status.property === 'playlist-pos' && typeof status.value === 'number') {
                // 更新当前播放项状态
                this.updateCurrentItemStatus(status.value);
            }

            if (status.property === 'volume' && typeof status.value === 'number') {
                this.config.onVolumeChange(status.value);
            }

            // 监听播放路径位置
            if (status.property === 'path' && typeof status.value === 'string') {
                // 解析url中的itemid
                const itemGuid = this.getItemIdFromFilename(status.value);
                if (!itemGuid) {
                    if (this.config.debug) {
                        log.debug('path changed: 无法从路径中解析出 itemGuid:', status.value);
                    }
                    return;
                }

                const currentItem = this.playlistItems.find(item => item.itemGuid === itemGuid);
                if (currentItem) {
                    const title = this.getTitle(currentItem);
                    // 设置窗口标题
                    this.mpvInstance?.setProperty('force-media-title', title).catch(err => {
                        if (this.config.debug) {
                            log.debug('设置窗口标题失败:', err);
                        }
                    });

                    // 尝试跳转到上次播放位置, 即将到达片尾不跳转
                    if (currentItem.ts > 0 && currentItem.ts <= 0.98 * currentItem.duration) {
                        // 使用重试机制进行跳转, 这里粗暴了点, 视频没加载没法跳，只能重试
                        this.seekWithRetry(currentItem.ts, 50000, 10);
                    }
                }

                const fnapi = this.getFnApi();
                // 获取并下载字幕
                fnapi.getSubtitle(itemGuid)
                    .then(fnapi.downloadSubtitle)
                    .then(subPaths => {
                        // 加载字幕
                        subPaths.forEach(subPath => {
                            const subName = path.basename(subPath).split("@")[0]; // 获取原始字幕名称
                            this.mpvInstance?.addSubtitles(subPath, "select", subName).catch(err => {
                                if (this.config.debug) {
                                    log.debug('加载字幕失败:', err);
                                }
                            });
                        });
                    });
            }
        });

        // 监听跳转事件
        this.mpvInstance.on('seek', (t: TimePosition) => {
            // Handle seek events
            if (this.config.debug) {
                log.debug('Seek event detected, new position:', t);
            }

            // 通知更新跳转
            const st = this.getStatus();
            st.ts = Math.floor(t.end);

            // 保存到全局的playlist
            this.saveCurrentItemStatus(st);
            this.emitEvent(EventType.PROGRESS, st);
        });
    }

    /**
     * 带重试机制的跳转函数
     * @param position 跳转位置（秒）
     * @param maxRetries 最大重试次数
     * @param delayMs 每次重试的延迟时间（毫秒）
     */
    private async seekWithRetry(position: number, maxRetries: number, delayMs: number): Promise<void> {
        let retryCount = 0;

        const attemptSeek = async (): Promise<void> => {
            return new Promise((resolve, reject) => {
                setTimeout(async () => {
                    if (!this.mpvInstance || !this.mpvInstance.isRunning()) {
                        reject(new Error('MPV 实例不存在或未运行'));
                        return;
                    }

                    try {
                        await this.mpvInstance.goToPosition(position);
                        if (this.config.debug) {
                            log.info(`跳转成功: 位置 ${position}s ${retryCount > 0 ? `(重试 ${retryCount} 次后成功)` : ''}`);
                        }
                        resolve();
                    } catch (error) {
                        retryCount++;
                        if (retryCount <= maxRetries) {
                            // 重试，使用固定延迟时间
                            setTimeout(() => {
                                attemptSeek().then(resolve).catch(reject);
                            }, delayMs);
                        } else {
                            log.info(`跳转失败，已达到最大重试次数 ${maxRetries} (位置: ${position}s):`, error);
                            reject(error);
                        }
                    }
                }, delayMs);
            });
        };

        try {
            await attemptSeek();
        } catch (error) {
            // 最终失败，记录错误但不抛出异常
            if (this.config.debug) {
                log.debug('path changed: 跳转到指定时间点最终失败:', error);
            }
        }
    }

    /**
     * 从 filename 中提取 itemId
     * @param filename 播放的文件名或 URL
     * @returns 提取的 itemId 或 null
     */
    public getItemIdFromFilename(filename: string): string | null {
        const url = new URL(filename);
        const itemGuid = url.pathname.split('/').pop();
        return itemGuid || null;
    }

    /**
     * 开始进度监控
     */
    private startProgressMonitoring(): void {
        this.mpvInstance?.on('timeposition', async (currentTime: number) => {
            if (!this.mpvInstance || !this.mpvInstance.isRunning()) {
                return;
            }

            const [duration, percentage, filename] = await Promise.all([
                this.mpvInstance.getDuration().catch(() => 0),
                this.mpvInstance.getPercentPosition().catch(() => 0),
                this.mpvInstance.getFilename().catch(() => 0)
            ]);

            if (duration === 0) {
                log.warn('视频时长为 0，无法获取进度信息');
                return;
            }

            // 从filename获取当前播放的itemGuid
            const itemGuid = this.getItemIdFromFilename(String(filename));
            if (!itemGuid) {
                log.warn('无法从文件名中解析出 itemGuid:', filename);
                return;
            }

            const progressData: PlayStatusData = this.getStatus();
            progressData.itemGuid = itemGuid;
            progressData.ts = Math.floor(currentTime);
            progressData.duration = Math.floor(duration);
            progressData.percentage = Math.floor(percentage);

            // 保存当前播放项状态
            this.saveCurrentItemStatus(progressData);
            // 更新全局状态
            this.updateGlobalStatus(progressData);
            // 节流处理
            const now = Date.now();
            if (now - this.lastProgressTime >= this.throttleInterval) {
                this.emitEvent(EventType.PROGRESS, progressData);
                this.lastProgressTime = now;
            }
        });
    }

    /**
     * 处理退出事件
     */
    private handleExit(code: number): void {
        if (!this.mpvInstance) return;
        this.clearPresentation();
        // 清理播放列表文件
        this.cleanupPlaylistFile();

        // 发射退出事件
        const event: PlayExitData = {
            code: code,
            status: this.getStatus()
        };

        this.emitEvent(EventType.EXIT, event);

        if (this.config.debug) {
            if (code !== 0) {
                log.error(`播放异常结束 (code ${code})`);
            } else {
                log.info('播放器正常退出');
            }
        }

        // 清理实例引用
        this.mpvInstance = null;
    }

    /**
     * 清理播放列表文件
     */
    private cleanupPlaylistFile(): void {
        if (this.playlistFilePath && fs.existsSync(this.playlistFilePath)) {
            try {
                fs.unlinkSync(this.playlistFilePath);
                if (this.config.debug) {
                    log.debug(`已清理播放列表文件: ${this.playlistFilePath}`);
                }
            } catch (error) {
                if (this.config.debug) {
                    log.debug('清理播放列表文件失败:', error);
                }
            }
            this.playlistFilePath = '';
        }
    }

    /**
     * 停止播放
     */
    stop(): void {
        if (this.mpvInstance) {
            try {
                log.info('停止播放');
                this.mpvInstance.quit().catch((error: any) => {
                    if (this.config.debug) {
                        log.debug('停止播放时出错:', error);
                    }
                });
            } catch (error) {
                if (this.config.debug) {
                    log.debug('停止播放异常:', error);
                }
            }

            // 手动触发退出事件
            this.handleExit(0);
        } else {
            // 如果实例已经不存在，也要清理播放列表文件和当前播放项 GUID
            this.cleanupPlaylistFile();
        }
    }

    /**
     * 检查是否正在播放
     */
    isPlaying(): boolean {
        return this.mpvInstance !== null && this.mpvInstance.isRunning();
    }

    getProcessId(): number | null {
        const instance = this.mpvInstance as (NodeMpv & { mpvPlayer?: ChildProcess }) | null;
        return instance?.mpvPlayer?.pid ?? null;
    }

    async controlGamepad(action: GamepadAction): Promise<boolean> {
        if (!this.mpvInstance?.isRunning()) return false;
        await this.mpvInstance.command('script-message', ['fntv-gamepad', action]);
        return true;
    }
}

// 注册 MPV 播放器到工厂
PlayerFactory.registerPlayer(PlayerType.MPV, MpvPlayer);
