import * as fs from 'node:fs';
import * as path from 'node:path';
import { app } from 'electron';

const runtimeRoot = app.isPackaged
    ? path.dirname(process.execPath)
    : app.getAppPath?.() || process.cwd();
export const IS_PORTABLE = process.argv.includes('--portable')
    || fs.existsSync(path.join(runtimeRoot, 'portable-mode'));
export const USER_DATA_PATH: string = process.env.FNTV_GAMEPAD_DATA_DIR
    || (IS_PORTABLE ? path.join(runtimeRoot, 'portable-data') : path.join(app.getPath('home'), '.fntv-gamepad'));
