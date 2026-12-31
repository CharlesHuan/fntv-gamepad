import { createHash } from 'crypto';

export const TV_PLAYER_MODULE_FILENAME = 'bf29a647181e25c03987ab8cc8f81a1a-DB2rIeMx.js';
const ORIGINAL_SHA256 = '51a668435ecba3abb272a0f6344612fde18fd2c64dc74e4557e7b45abe14984f';

export const TV_PLAYER_SHARED_MODULE_FILENAME = '5e689e2b01672bf33996e75d5e372ff6-CS37gZfS.js';
export const TV_PLAYER_SCROLL_MODULE_FILENAME = 'e92c63c8ab9671f6200ee284dd2121ea-D05-dosK.js';
const PLAYER_099_FILENAME = 'bf29a647181e25c03987ab8cc8f81a1a-C0GXBLBd.js';
const PLAYER_099_SHA256 = '0063665dd9b29ebf96366ee7cc6825a6be7104a92b326d88a4d106b89fc95b85';
export const TV_PLAYER_MODULE_FILENAMES = [
    TV_PLAYER_MODULE_FILENAME, TV_PLAYER_SHARED_MODULE_FILENAME, TV_PLAYER_SCROLL_MODULE_FILENAME, PLAYER_099_FILENAME,
];
const SHARED_SHA256 = '7d0bbd592c13785010d305084d9bc2ec0eb3c4b15919f4863dcd80b8146d44ee';
const SCROLL_SHA256 = 'b3c19dc9880a8a9c6911d368e2eea89b9692770f299c3a260d291bbdfea0c10e';

export const ORIGINAL_HLS_FRAGMENT_SELECTION = 'let t=a[e+1];d=d.sn<o&&this.fragmentTracker.getState(t)!==FragmentState.OK?t:null';

// A shorter audio tail can leave the common buffered end inside an already
// appended fragment while its video-only successor is also appended. Continue
// the existing VOD loading path instead of leaving the remaining tail unselected.
// The native loader, EOS handling and episode navigation retain ownership.
export const TV_HLS_FRAGMENT_SELECTION = `let t=a[e+1];
if(this.playlistType===PlaylistLevelType.MAIN&&n.live===false&&!this.loadingParts&&!n.partList?.length&&!this.media?.seeking&&!d.gap&&this.fragmentTracker.getState(d)===FragmentState.OK&&t&&this.fragmentTracker.getState(t)===FragmentState.OK){
    let fntvPrevious=d,fntvIndex=e+1;
    while(t&&t.sn<=o&&t.sn===fntvPrevious.sn+1&&t.level===d.level&&t.cc===d.cc&&t.type===d.type&&!t.gap){
        if(this.fragmentTracker.getState(t)!==FragmentState.OK)return t;
        fntvPrevious=t;
        t=a[++fntvIndex];
    }
    return null;
}
d=d.sn<o&&this.fragmentTracker.getState(t)!==FragmentState.OK?t:null`;

export const ORIGINAL_SCROLL_LISTENER_COMPONENT = 'function zi(e,t,n){let r=Ri(t);(0,Q.useEffect)(()=>{function t(e){r.current(e)}return e&&window.addEventListener(e,t,n),()=>{e&&window.removeEventListener(e,t)}},[e])}';
export const TV_SCROLL_LISTENER_COMPONENT = 'function zi(e,t,n){let r=Ri(t);(0,Q.useEffect)(()=>{function t(e){r.current(e)}return e&&window.addEventListener(e,t,n),()=>{e&&window.removeEventListener(e,t,n)}},[e])}';
const ORIGINAL_SHARED_POPPER_COMPONENT = "PlayerPopper=({className:e,style:t,children:n,popperChildren:r,hideDelay:i=50,spacing:a,player:o,getPopupContainer:s,onVisibleChange:c,persistent:l=!1})=>{let u=16,d=import_react.useRef(null),f=import_react.useRef(null),[p,m]=(0,import_react.useState)(!1),g=(0,import_react.useRef)(),_=(0,import_react.useRef)(void 0),x=useMemoizedFn(()=>{_.current=Date.now(),m(!1)}),S=useMemoizedFn(()=>{o?.focus({autoHide:!1})}),C=useMemoizedFn(e=>{if(clearTimeout(g.current),y(_.current)&&Date.now()-_.current<100)return;let t=e.target;if(d.current&&d.current.contains(t)){S(),m(!0);return}if(f.current&&f.current.contains(t)){S(),m(!0);return}l||(g.current=setTimeout(()=>{m(!1)},i))}),T=useMemoizedFn(e=>{if(!l||!p)return;let t=e.target;d.current&&!d.current.contains(t)&&f.current&&!f.current.contains(t)&&x()}),E=useMemoizedFn(e=>{!l||!p||(e.clientX<=0||e.clientY<=0||e.clientX>=window.innerWidth||e.clientY>=window.innerHeight)&&x()});(0,import_react.useEffect)(()=>{p&&S()},[S,p]),(0,import_react.useEffect)(()=>(document.addEventListener(`mouseover`,C),l&&(document.addEventListener(`click`,T),document.addEventListener(`mouseleave`,E)),()=>{document.removeEventListener(`mouseover`,C),document.removeEventListener(`click`,T),document.removeEventListener(`mouseleave`,E)}),[]);let D=import_react.useMemo(()=>typeof a==`number`?16+a:a&&Number.isFinite(a.y)?16+a.y:16,[a]),O=import_react.useMemo(()=>({...t,\"--player-popper-hover-bridge-height\":`${D}px`}),[D,t]);return(0,import_jsx_runtime.jsx)(Popover,{visible:p,trigger:`custom`,getPopupContainer:()=>s?.()||getDefaultPopupContainer(),position:`top`,className:cn(`trim-ui__player--popover mb-4`,e),style:O,spacing:a,content:(0,import_jsx_runtime.jsx)(PlayerPopperStoreProvider,{close:x,getPopupContainer:()=>f.current,children:(0,import_jsx_runtime.jsx)(`div`,{className:`max-h-[690px]`,\"data-player-popper-content\":`true`,ref:f,children:r})}),onVisibleChange:c,children:(0,import_jsx_runtime.jsx)(`div`,{className:`flex h-full items-center justify-center`,ref:d,children:n})})}";

export const TV_SHARED_POPPER_COMPONENT = `PlayerPopper=({className,style,children,popperChildren,hideDelay=50,spacing,player,getPopupContainer,onVisibleChange,persistent=false,controlled=false})=>{
    const triggerRef=import_react.useRef(null);
    const contentRef=import_react.useRef(null);
    const [visible,setVisible]=import_react.useState(false);
    const hideTimer=import_react.useRef();
    const lastClose=import_react.useRef();
    const lastNotified=import_react.useRef();
    const notifyVisible=useMemoizedFn(next=>{
        if(controlled&&lastNotified.current===next)return;
        lastNotified.current=next;
        onVisibleChange?.(next);
    });
    const close=useMemoizedFn(()=>{
        lastClose.current=Date.now();
        clearTimeout(hideTimer.current);
        setVisible(false);
    });
    const sourceClose=useMemoizedFn(()=>{
        const kind=triggerRef.current?.closest('.plugin-placeholder')?.dataset.index;
        if(controlled&&(kind==='3'||kind==='5'))return;
        close();
    });
    const focusPlayer=useMemoizedFn(()=>player?.focus({autoHide:false}));
    const hover=useMemoizedFn(event=>{
        clearTimeout(hideTimer.current);
        if(controlled)return;
        if(y(lastClose.current)&&Date.now()-lastClose.current<100)return;
        const target=event.target;
        if(triggerRef.current?.contains(target)||contentRef.current?.contains(target)){
            focusPlayer();setVisible(true);return;
        }
        if(!persistent)hideTimer.current=setTimeout(()=>setVisible(false),hideDelay);
    });
    const clickAway=useMemoizedFn(event=>{
        if(!persistent||!visible)return;
        const path=event.composedPath();
        const trigger=triggerRef.current,content=contentRef.current;
        if(trigger&&content&&!path.includes(trigger)&&!path.includes(content)
            &&!trigger.contains(event.target)&&!content.contains(event.target))close();
    });
    const leaveWindow=useMemoizedFn(event=>{
        if(controlled||!persistent||!visible)return;
        if(event.clientX<=0||event.clientY<=0||event.clientX>=window.innerWidth||event.clientY>=window.innerHeight)close();
    });
    const changeVisibility=useMemoizedFn(event=>{
        if(!controlled||typeof event.detail!=='boolean')return;
        if(event.target!==triggerRef.current&&event.target!==contentRef.current)return;
        clearTimeout(hideTimer.current);
        if(event.detail){
            contentRef.current?.removeAttribute('data-fntv-player-outgoing');
            setVisible(true);
        }else close();
    });
    import_react.useLayoutEffect(()=>{
        if(!controlled)return;
        document.addEventListener('fntv-player-visibility',changeVisibility,true);
        return()=>document.removeEventListener('fntv-player-visibility',changeVisibility,true);
    },[controlled,changeVisibility]);
    import_react.useLayoutEffect(()=>{
        if(controlled)notifyVisible(visible);
    },[controlled,visible,notifyVisible]);
    import_react.useEffect(()=>{if(visible)focusPlayer()},[focusPlayer,visible]);
    import_react.useEffect(()=>{
        document.addEventListener('mouseover',hover);
        if(persistent){
            document.addEventListener('click',clickAway);
            document.addEventListener('mouseleave',leaveWindow);
        }
        return()=>{
            clearTimeout(hideTimer.current);
            document.removeEventListener('mouseover',hover);
            document.removeEventListener('click',clickAway);
            document.removeEventListener('mouseleave',leaveWindow);
        };
    },[]);
    const bridge=typeof spacing==='number'?16+spacing:spacing&&Number.isFinite(spacing.y)?16+spacing.y:16;
    const popoverStyle=import_react.useMemo(()=>({...style,'--player-popper-hover-bridge-height':bridge+'px'}),[bridge,style]);
    return(0,import_jsx_runtime.jsx)(Popover,{
        visible,trigger:'custom',keepDOM:controlled,motion:controlled?false:undefined,
        returnFocusOnClose:controlled?false:undefined,
        getPopupContainer:()=>getPopupContainer?.()||getDefaultPopupContainer(),
        position:'top',className:cn('trim-ui__player--popover mb-4',className),
        style:popoverStyle,spacing,
        content:(0,import_jsx_runtime.jsx)(PlayerPopperStoreProvider,{
            close:sourceClose,getPopupContainer:()=>contentRef.current,
            children:(0,import_jsx_runtime.jsx)('div',{
                className:'max-h-[690px]','data-player-popper-content':'true',
                'data-fntv-player-native-source':controlled?'1':undefined,
                'data-fntv-player-native-kind':controlled?triggerRef.current?.closest('.plugin-placeholder')?.dataset.index:undefined,
                ref:contentRef,children:popperChildren
            })
        }),
        onVisibleChange:notifyVisible,
        children:(0,import_jsx_runtime.jsx)('div',{
            className:'flex h-full items-center justify-center',ref:triggerRef,
            'data-fntv-player-native-adapter':controlled?'1':undefined,children
        })
    });
}`;

const ORIGINAL_SPEED_DROPDOWN_COMPONENT = 'Jm=({className:e,position:t=`top`,clickToHide:n=!0,trigger:r=`hover`,...i})=>{let{sharedMountPoint:a}=L();return(0,Q.jsx)(He,{getPopupContainer:()=>a?.current||document.body,className:m(`trim-ui__player--dropdown mb-4`,e),position:t,clickToHide:n,trigger:r,...i})}';

export const TV_SPEED_DROPDOWN_COMPONENT = `Jm=({className,position='top',...props})=>{
    const {sharedMountPoint}=L();
    const [visible,setVisible]=z.useState(false);
    const rootRef=z.useRef(null);
    const contentRef=z.useRef(null);
    z.useLayoutEffect(()=>{
        const root=rootRef.current;
        if(!root)return;
        const changeVisibility=event=>{
            if(typeof event.detail!=='boolean')return;
            if(event.detail){
                for(const node of contentRef.current?.querySelectorAll('[data-fntv-player-outgoing], [data-fntv-speed-closing]')||[]){
                    node.removeAttribute('data-fntv-player-outgoing');
                    node.removeAttribute('data-fntv-speed-closing');
                }
            }
            setVisible(event.detail);
        };
        root.addEventListener('fntv-speed-visibility',changeVisibility);
        return()=>root.removeEventListener('fntv-speed-visibility',changeVisibility);
    },[]);
    return(0,Q.jsx)('div',{
        ref:rootRef,
        'data-fntv-speed-native-adapter':'1',
        style:{display:'contents'},
        children:(0,Q.jsx)(He,{
            ...props,
            getPopupContainer:()=>sharedMountPoint?.current||document.body,
            className:m('trim-ui__player--dropdown mb-4',className),
            position,
            render:(0,Q.jsx)('div',{ref:contentRef,style:{display:'contents'},children:props.render}),
            clickToHide:false,
            trigger:'custom',
            visible,
            motion:false,
            keepDOM:true,
            returnFocusOnClose:false,
            mouseEnterDelay:0,
            mouseLeaveDelay:0,
            onVisibleChange:next=>{
                setVisible(next);
                props.onVisibleChange?.(next);
            }
        })
    });
}`;

const ORIGINAL_PLAYER_POPPER_COMPONENT = 'Tf=e=>{let{player:t,sharedMountPoint:n}=L();return(0,Q.jsx)(ko,{...e,player:t,getPopupContainer:()=>n?.current||document.body})}';

export const TV_PLAYER_POPPER_COMPONENT = `Tf=props=>{
    const {player,sharedMountPoint}=L();
    return(0,Q.jsx)(ko,{
        ...props,
        persistent:true,
        controlled:true,
        player,
        getPopupContainer:()=>sharedMountPoint?.current||document.body
    });
}`;

const ORIGINAL_SETTINGS_COMPONENT = 'i_=({popperVisible:e})=>{let[t,n]=z.useState(Vg.Home),r=(0,z.useRef)(null);return(0,Q.jsx)(`div`,{className:`max-h-[442px] w-[400px]`,children:(0,Q.jsx)(mt,{className:`max-h-[442px]`,ref:r,children:(0,Q.jsx)(`div`,{className:`flex flex-col gap-2 p-2 text-white`,children:(0,z.useMemo)(()=>{switch(t){case Vg.VideoFill:return(0,Q.jsx)(Jg,{});case Vg.Audio:return(0,Q.jsx)(Mg,{});case Vg.Advanced:return(0,Q.jsx)(_g,{scrollRef:r});case Vg.SkipOpeningAndEnding:return(0,Q.jsx)(qg,{popperVisible:e});default:return(0,Q.jsx)(Hg,{setCurIndex:n})}},[t,e])})})})}';

// These components and hooks remain in their original module and providers.
// Only their mounting and navigation lifecycle changes to persistent TV pages.
export const TV_SETTINGS_COMPONENT = `i_=({popperVisible:visible})=>{
    const [page,setPage]=z.useState(Vg.Home);
    const scrollRef=z.useRef(null);
    const rootRef=z.useRef(null);
    const {mediaInfo}=L();
    const {skipEnabled}=zg();
    const {audioList}=Dg();
    const canAudio=Dr(mediaInfo?.streamData)||audioList.length>0;
    const canAdvanced=!mediaInfo?.isDirectLinkEnabled;
    const pages=[
        ['home',Vg.Home,Hg,{setCurIndex:setPage},true],
        ['ratio',Vg.VideoFill,Jg,{},true],
        ['audio',Vg.Audio,Mg,{},canAudio],
        ['advanced',Vg.Advanced,_g,{scrollRef},canAdvanced],
        ['auto',Vg.SkipOpeningAndEnding,qg,{popperVisible:visible&&page===Vg.SkipOpeningAndEnding},skipEnabled]
    ];
    const activePage=pages.some(entry=>entry[1]===page&&entry[4])?page:Vg.Home;
    z.useLayoutEffect(()=>{
        if(page!==activePage)setPage(activePage);
    },[page,activePage]);
    z.useLayoutEffect(()=>{
        const root=rootRef.current;
        if(!root)return;
        const navigate=event=>{
            const target=pages.find(entry=>entry[0]===event.detail&&entry[4]);
            if(target)setPage(target[1]);
        };
        root.addEventListener('fntv-settings-navigate',navigate);
        return()=>root.removeEventListener('fntv-settings-navigate',navigate);
    },[canAudio,canAdvanced,skipEnabled]);
    z.useLayoutEffect(()=>{
        const root=rootRef.current;
        if(!root)return;
        root.dispatchEvent(new Event('fntv-settings-state',{bubbles:true}));
    },[activePage,visible,canAudio,canAdvanced,skipEnabled]);
    return(0,Q.jsx)('div',{
        ref:rootRef,
        className:'max-h-[442px] w-[400px]',
        'data-fntv-settings-native-adapter':'1',
        children:(0,Q.jsx)(mt,{
            className:'max-h-[442px]',ref:scrollRef,
            children:pages.filter(entry=>entry[4]).map(([key,value,Component,props])=>
                (0,Q.jsx)('div',{
                    'data-fntv-settings-native-page':key,
                    hidden:activePage!==value,
                    style:{display:activePage===value?'contents':'none'},
                    children:(0,Q.jsx)('div',{
                        className:'flex flex-col gap-2 p-2 text-white',
                        children:(0,Q.jsx)(Component,props)
                    })
                },key)
            )
        })
    });
}`;

// Ordinary quality uses ug with its lg routine and sg advanced children.

export const ORIGINAL_QUALITY_COMPONENT = "ug=()=>{let{t:e}=i(),{mediaInfo:t}=L(),n=Dr(t?.streamData),[r,a]=z.useState(0);return(0,Q.jsx)(`div`,{className:m(`w-[320px]`,{\"max-h-[calc(100vh-[50px]-[72px]-[50px])]\":fe.mobile}),children:(0,Q.jsx)(mt,{className:`h-full`,children:(0,Q.jsx)(`div`,{className:`flex flex-col gap-2 p-2 text-white`,children:(0,z.useMemo)(()=>n?(0,Q.jsxs)(Q.Fragment,{children:[(0,Q.jsx)(Vo,{children:(0,Q.jsx)(`div`,{className:`group flex w-full justify-between`,children:(0,Q.jsx)(`div`,{children:e(`player.resolution.title`)})})}),(0,Q.jsx)(Tr,{className:`h-[200px]`})]}):r===0?(0,Q.jsx)(lg,{setCurIndex:a}):(0,Q.jsx)(sg,{}),[r,n,e])})})})}";

export const TV_QUALITY_COMPONENT = `ug=()=>{
    const {t}=i();
    const {mediaInfo}=L();
    const analyzing=Dr(mediaInfo?.streamData);
    const {qualityOptions}=$h();
    const canAdvanced=!analyzing&&qualityOptions.length>0;
    const [page,setPage]=z.useState(0);
    const activePage=page===1&&canAdvanced?1:0;
    const rootRef=z.useRef(null);
    z.useLayoutEffect(()=>{
        if(page!==activePage)setPage(activePage);
    },[page,activePage]);
    z.useLayoutEffect(()=>{
        const root=rootRef.current;
        if(!root)return;
        const navigate=event=>{
            if(event.detail==='routine')setPage(0);
            else if(event.detail==='advanced'&&canAdvanced)setPage(1);
        };
        root.addEventListener('fntv-quality-navigate',navigate);
        return()=>root.removeEventListener('fntv-quality-navigate',navigate);
    },[canAdvanced]);
    z.useLayoutEffect(()=>{
        rootRef.current?.dispatchEvent(new Event('fntv-quality-state',{bubbles:true}));
    },[activePage,analyzing,canAdvanced]);
    const pages=[['routine',0,lg,{setCurIndex:setPage}],['advanced',1,sg,{}]];
    return(0,Q.jsx)('div',{
        ref:rootRef,
        className:m('w-[320px]',{'max-h-[calc(100vh-[50px]-[72px]-[50px])]':fe.mobile}),
        'data-fntv-quality-native-adapter':'1',
        'data-fntv-quality-native-can-advanced':String(canAdvanced),
        'data-fntv-quality-native-analyzing':String(analyzing),
        children:(0,Q.jsx)(mt,{
            className:'h-full',
            children:analyzing?(0,Q.jsxs)('div',{
                className:'flex flex-col gap-2 p-2 text-white',
                children:[(0,Q.jsx)(Vo,{children:(0,Q.jsx)('div',{
                    className:'group flex w-full justify-between',
                    children:(0,Q.jsx)('div',{children:t('player.resolution.title')})
                })}),(0,Q.jsx)(Tr,{className:'h-[200px]'})]
            }):pages.filter(entry=>entry[1]===0||canAdvanced).map(([key,index,Component,props])=>
                (0,Q.jsx)('div',{
                    'data-fntv-quality-native-page':key,
                    hidden:activePage!==index,
                    style:{display:activePage===index?'contents':'none'},
                    children:(0,Q.jsx)('div',{
                        className:'flex flex-col gap-2 p-2 text-white',
                        children:(0,Q.jsx)(Component,props)
                    })
                },key)
            )
        })
    });
}`;

// Keep the advanced component current when its real selected indices change.

export const ORIGINAL_ADVANCED_QUALITY_COMPONENT = "sg=()=>{let{setManualSelected:e,isSelectedByMainMenu:t,setIsSelectedByMainMenu:n}=Gh(),{currentQuality:r,qualityOptions:a,resolutionIdx:o,qualityIdx:s,selectQuality:c,lockChangeQuality:l}=$h(),[u,d]=z.useState(o),[f,p]=z.useState(s),{close:m}=Ao(),h=(0,z.useRef)(o),g=(0,z.useRef)(s),{getBitrateLabel:_}=yr(),y=(0,z.useMemo)(()=>{let{resolution:e,remux:t,bitrate:n,isProgressive:i}=r||{};return v([En(e,!!i),_(n,t)])},[r,_]),{t:b}=i();return(0,Q.jsxs)(Q.Fragment,{children:[(0,Q.jsx)(Vo,{className:`!cursor-default`,children:(0,Q.jsxs)(`div`,{className:`flex w-full justify-between text-sm leading-sm`,children:[(0,Q.jsx)(`span`,{className:`text-[var(--semi-color-text-1)]`,children:b(`player.resolution.customTitle`)}),(0,Q.jsx)(`span`,{className:`text-[var(--semi-color-primary)]`,children:y})]})}),(0,Q.jsxs)(`div`,{className:`flex justify-between gap-2`,children:[(0,Q.jsxs)(`div`,{className:`flex w-32 shrink-0 flex-col gap-2`,children:[a.map((e,t)=>(0,Q.jsx)(Po,{onClick:()=>{u!==t&&(d(t),p(t===h.current?g.current:-1))},showArrow:!0,selected:u===t,children:(0,Q.jsx)(`div`,{className:`leading-base`,children:En(e.value,!!e?.isProgressive)})},t)),(0,Q.jsx)(`div`,{className:`h-[34px]`}),(0,Q.jsx)(`div`,{className:`h-[34px]`})]}),(0,Q.jsx)(`div`,{className:`flex flex-1 flex-col gap-2 overflow-hidden`,children:a[u]?.children?.map((r,i)=>(0,Q.jsx)(Po,{onClick:()=>{l.current=!1,n(!1),e(!0),c(u,i,{manual:!0}),m()},showArrow:!1,isChild:!0,selected:!(!r.remux&&t.current)&&f===i,children:(0,Q.jsx)(`div`,{children:r.label})},i))})]})]})}";

export const TV_ADVANCED_QUALITY_COMPONENT = "sg=()=>{let{setManualSelected:e,isSelectedByMainMenu:t,setIsSelectedByMainMenu:n}=Gh(),{currentQuality:r,qualityOptions:a,resolutionIdx:o,qualityIdx:s,selectQuality:c,lockChangeQuality:l}=$h(),[u,d]=z.useState(o),[f,p]=z.useState(s),{close:m}=Ao(),h=(0,z.useRef)(o),g=(0,z.useRef)(s),{getBitrateLabel:_}=yr(),y=(0,z.useMemo)(()=>{let{resolution:e,remux:t,bitrate:n,isProgressive:i}=r||{};return v([En(e,!!i),_(n,t)])},[r,_]),{t:b}=i();(0,z.useLayoutEffect)(()=>{d(o),p(s),h.current=o,g.current=s},[o,s]);return(0,Q.jsxs)(Q.Fragment,{children:[(0,Q.jsx)(Vo,{className:`!cursor-default`,children:(0,Q.jsxs)(`div`,{className:`flex w-full justify-between text-sm leading-sm`,children:[(0,Q.jsx)(`span`,{className:`text-[var(--semi-color-text-1)]`,children:b(`player.resolution.customTitle`)}),(0,Q.jsx)(`span`,{className:`text-[var(--semi-color-primary)]`,children:y})]})}),(0,Q.jsxs)(`div`,{className:`flex justify-between gap-2`,children:[(0,Q.jsxs)(`div`,{className:`flex w-32 shrink-0 flex-col gap-2`,children:[a.map((e,t)=>(0,Q.jsx)(Po,{onClick:()=>{u!==t&&(d(t),p(t===h.current?g.current:-1))},showArrow:!0,selected:u===t,children:(0,Q.jsx)(`div`,{className:`leading-base`,children:En(e.value,!!e?.isProgressive)})},t)),(0,Q.jsx)(`div`,{className:`h-[34px]`}),(0,Q.jsx)(`div`,{className:`h-[34px]`})]}),(0,Q.jsx)(`div`,{className:`flex flex-1 flex-col gap-2 overflow-hidden`,children:a[u]?.children?.map((r,i)=>(0,Q.jsx)(Po,{onClick:()=>{l.current=!1,n(!1),e(!0),c(u,i,{manual:!0}),m()},showArrow:!1,isChild:!0,selected:!(!r.remux&&t.current)&&f===i,children:(0,Q.jsx)(`div`,{children:r.label})},i))})]})]})}";

// Lm/Im/Pm direct-link and cloud quality remains a separate source branch.

// Direct-link/cloud source retains Im/Pm/Om and advertises its real single-page capability.
export const ORIGINAL_DIRECT_QUALITY_COMPONENT = "Im=()=>{let{t:e}=i(),{qualityList:t,qualityIndex:n}=Am(),{mediaInfo:r}=L(),{streamData:a}=r||{},{cloud_storage_info:o}=a||{},{cloud_storage_type:s}=o||{},c=(0,z.useMemo)(()=>Nt(s),[s]),{dotInfo:l,qualitiesWithHighlight:u}=Pn({allQualities:t}),d=m(`w-[320px]`,{\"max-h-[calc(100vh-[50px]-[72px]-[50px])]\":fe.mobile}),f=(0,z.useMemo)(()=>{let t=l.visible?(0,Q.jsxs)(`div`,{className:`flex items-start`,children:[(0,Q.jsx)(Mi,{className:`mr-[6px] mt-[6px] size-[6px]`}),(0,Q.jsx)(I.Text,{type:`tertiary`,size:`small`,children:e(`player.netdiskResolution.recommendTips`)})]}):null,n=c?null:(0,Q.jsx)(Om,{});return t||n?(0,Q.jsxs)(Q.Fragment,{children:[(0,Q.jsx)(Ie,{}),(0,Q.jsx)(Po,{showArrow:!1,selected:!1,children:(0,Q.jsxs)(`div`,{className:`flex w-full flex-col gap-2`,children:[t,n]})})]}):null},[l.visible,c,e]);return(0,Q.jsx)(`div`,{className:d,children:(0,Q.jsx)(mt,{className:`h-full`,children:(0,Q.jsxs)(`div`,{className:`flex flex-col gap-2 p-2 text-white`,children:[(0,Q.jsx)(Vo,{children:(0,Q.jsx)(`span`,{children:e(`player.netdiskResolution.title`)})}),u.map((e,t)=>(0,Q.jsx)(Pm,{index:t,quality:e,selected:n===t,disabled:e.is_m3u8},e.bitrate+e.url)),f]})})})}";

export const TV_DIRECT_QUALITY_COMPONENT = "Im=()=>{let{t:e}=i(),{qualityList:t,qualityIndex:n}=Am(),{mediaInfo:r}=L(),{streamData:a}=r||{},{cloud_storage_info:o}=a||{},{cloud_storage_type:s}=o||{},c=(0,z.useMemo)(()=>Nt(s),[s]),{dotInfo:l,qualitiesWithHighlight:u}=Pn({allQualities:t}),d=m(`w-[320px]`,{\"max-h-[calc(100vh-[50px]-[72px]-[50px])]\":fe.mobile}),f=(0,z.useMemo)(()=>{let t=l.visible?(0,Q.jsxs)(`div`,{className:`flex items-start`,children:[(0,Q.jsx)(Mi,{className:`mr-[6px] mt-[6px] size-[6px]`}),(0,Q.jsx)(I.Text,{type:`tertiary`,size:`small`,children:e(`player.netdiskResolution.recommendTips`)})]}):null,n=c?null:(0,Q.jsx)(Om,{});return t||n?(0,Q.jsxs)(Q.Fragment,{children:[(0,Q.jsx)(Ie,{}),(0,Q.jsx)(Po,{showArrow:!1,selected:!1,children:(0,Q.jsxs)(`div`,{className:`flex w-full flex-col gap-2`,children:[t,n]})})]}):null},[l.visible,c,e]);return(0,Q.jsx)(`div`,{className:d,\"data-fntv-quality-native-adapter\":\"1\",\"data-fntv-quality-native-can-advanced\":\"false\",\"data-fntv-quality-native-analyzing\":\"false\",children:(0,Q.jsx)(mt,{className:`h-full`,children:(0,Q.jsxs)(`div`,{className:`flex flex-col gap-2 p-2 text-white`,children:[(0,Q.jsx)(Vo,{children:(0,Q.jsx)(`span`,{children:e(`player.netdiskResolution.title`)})}),u.map((e,t)=>(0,Q.jsx)(Pm,{index:t,quality:e,selected:n===t,disabled:e.is_m3u8},e.bitrate+e.url)),f]})})})}";

const ORIGINAL_SUBTITLE_COMPONENT = "Iv=()=>{let{currentPanel:e,setCurrentPanel:t}=x_(),n=(0,z.useRef)(null);return(0,z.useEffect)(()=>{t(s_.ManageSubtitle)},[]),e===s_.AddSubtitle?null:e===s_.AdjustSubtitle?(0,Q.jsx)(Vr.Container,{children:(0,Q.jsx)(M_,{})}):(0,Q.jsx)(Vr.Container,{className:`!w-[360px]`,containerRef:n,children:(0,Q.jsx)(Fv,{containerRef:n})})}";

export const TV_SUBTITLE_COMPONENT = `Iv=()=>{
    const {currentPanel,setCurrentPanel,subtitleEnabled,attrDisabled}=x_();
    const containerRef=z.useRef(null);
    const rootRef=z.useRef(null);
    const page=currentPanel===s_.AdjustSubtitle?'adjust':'select';
    const adding=currentPanel===s_.AddSubtitle;
    z.useEffect(()=>{setCurrentPanel(s_.ManageSubtitle)},[]);
    z.useLayoutEffect(()=>{
        const root=rootRef.current;
        if(!root)return;
        const navigate=event=>{
            if(event.detail==='select')setCurrentPanel(s_.ManageSubtitle);
            else if(event.detail==='adjust')setCurrentPanel(s_.AdjustSubtitle);
        };
        root.addEventListener('fntv-track-navigate',navigate);
        return()=>root.removeEventListener('fntv-track-navigate',navigate);
    },[setCurrentPanel]);
    z.useLayoutEffect(()=>{
        rootRef.current?.dispatchEvent(new Event('fntv-track-state',{bubbles:true}));
    },[page,adding,subtitleEnabled,attrDisabled]);
    return(0,Q.jsxs)('div',{
        ref:rootRef,
        'data-fntv-track-native-adapter':'1',
        'data-fntv-track-page':page,
        'data-fntv-track-adjustable':String(Boolean(subtitleEnabled&&!attrDisabled)),
        hidden:adding,
        style:{display:adding?'none':'contents'},
        children:[
            (0,Q.jsx)('div',{
                'data-fntv-track-native-page':'select',hidden:page!=='select',
                style:{display:page==='select'?'contents':'none'},
                children:(0,Q.jsx)(Vr.Container,{
                    className:'!w-[360px]',containerRef,
                    children:(0,Q.jsx)(Fv,{containerRef})
                })
            },'select'),
            (0,Q.jsx)('div',{
                'data-fntv-track-native-page':'adjust',hidden:page!=='adjust',
                style:{display:page==='adjust'?'contents':'none'},
                children:(0,Q.jsx)(Vr.Container,{children:(0,Q.jsx)(M_,{})})
            },'adjust')
        ]
    });
}`;


export const ORIGINAL_EPISODE_NUMBER_COMPONENT = "ph=({tabClicked:e,activeGroup:t,validRenderList:n,className:r})=>{let i=(0,z.useRef)(null),{totalRows:a,rowWidth:o,rowHeight:s}=(0,z.useMemo)(()=>({totalRows:Math.ceil(n.length/uh),rowWidth:uh*ch+(uh-1)*lh,rowHeight:ch+lh}),[n.length]),c=In({count:a,getScrollElement:()=>i.current,estimateSize:()=>s,overscan:fh}),l=F(t=>{let n=Math.floor(t/uh);c.scrollToIndex(n,{align:`start`,behavior:e.current?`smooth`:`auto`})});return(0,z.useEffect)(()=>{if(!i.current)return;let e=N(t).filter(e=>!Sa(e.guid))?.[0]?.guid;if(!e)return;let r=n.findIndex(t=>t.guid===e);r!==-1&&setTimeout(()=>{l(r)},50)},[t,n,l]),(0,Q.jsx)(rh,{type:`list`,children:(0,Q.jsx)(`div`,{className:m(`box-border size-full`,r),children:(0,Q.jsx)(mt,{className:`size-full`,ref:i,extraThumbStyle:{marginRight:`4px`},children:(0,Q.jsx)(`div`,{className:`relative w-full`,style:{height:`${c.getTotalSize()}px`,padding:`${dh}px`},children:c.getVirtualItems().map(e=>{let t=e.index*uh,r=Math.min(t+uh,n.length);return(0,Q.jsx)(`div`,{className:`absolute top-0 flex items-start justify-start`,style:{left:`${dh}px`,width:`${o}px`,height:`${e.size}px`,transform:`translateY(${e.start}px)`,gap:`${lh}px`},children:Array.from({length:r-t},(e,r)=>{let i=n[t+r];return(0,Q.jsx)(`div`,{style:{width:`${ch}px`,height:`${ch}px`,flexShrink:0},children:(0,Q.jsx)(sh,{...i})},i.guid)})},e.key)})})})})})}";

export const TV_EPISODE_NUMBER_COMPONENT = `ph=({tabClicked:e,activeGroup:t,validRenderList:n,className:rootClassName})=>{
    const scrollRef=(0,z.useRef)(null);
    const {id:currentGuid}=r();
    const [viewport,setViewport]=(0,z.useState)(()=>({width:window.innerWidth,height:window.innerHeight}));
    (0,z.useEffect)(()=>{
        const resize=()=>setViewport(previous=>previous.width===window.innerWidth&&previous.height===window.innerHeight?previous:{width:window.innerWidth,height:window.innerHeight});
        window.addEventListener('resize',resize);
        document.addEventListener('fullscreenchange',resize);
        return()=>{window.removeEventListener('resize',resize);document.removeEventListener('fullscreenchange',resize)};
    },[]);
    const columns=15;
    const layout=(0,z.useMemo)(()=>{
        const unit=Math.min(viewport.width/1920,viewport.height/1080);
        const gap=18*unit;
        const buttonHeight=64*unit;
        const rowWidth=Math.max(1,viewport.width-80*unit);
        return{gap,buttonHeight,rowWidth,buttonWidth:(rowWidth-(columns-1)*gap)/columns,rowHeight:buttonHeight+gap};
    },[viewport.width,viewport.height]);
    const totalRows=Math.ceil(n.length/columns);
    const virtualizer=In({count:totalRows,getScrollElement:()=>scrollRef.current,estimateSize:()=>layout.rowHeight,overscan:fh});
    (0,z.useEffect)(()=>{virtualizer.measure()},[virtualizer,layout.rowHeight]);
    const scrollToEpisode=F(index=>virtualizer.scrollToIndex(Math.floor(index/columns),{align:'start',behavior:'auto'}));
    (0,z.useEffect)(()=>{
        if(!scrollRef.current)return;
        const firstGuid=N(t).filter(item=>!Sa(item.guid))?.[0]?.guid;
        if(!firstGuid)return;
        const index=n.findIndex(item=>item.guid===firstGuid);
        if(index===-1)return;
        const timer=setTimeout(()=>scrollToEpisode(index),50);
        return()=>clearTimeout(timer);
    },[t,n,scrollToEpisode]);
    return(0,Q.jsx)(rh,{type:'list',children:(0,Q.jsx)('div',{
        className:m('box-border size-full',rootClassName),
        children:(0,Q.jsx)(mt,{
            className:'size-full',ref:scrollRef,extraThumbStyle:{marginRight:'4px'},
            children:(0,Q.jsx)('div',{
                className:'relative w-full',
                'data-fntv-episode-grid-columns':columns,
                'data-fntv-episode-grid-count':n.length,
                'data-fntv-episode-grid-row-height':layout.rowHeight,
                style:{height:\`\${virtualizer.getTotalSize()}px\`,padding:0},
                children:virtualizer.getVirtualItems().map(row=>{
                    const firstIndex=row.index*columns;
                    const endIndex=Math.min(firstIndex+columns,n.length);
                    return(0,Q.jsx)('div',{
                        className:'absolute top-0 flex items-start justify-start',
                        style:{left:0,width:\`\${layout.rowWidth}px\`,height:\`\${row.size}px\`,transform:\`translateY(\${row.start}px)\`,gap:\`\${layout.gap}px\`},
                        children:Array.from({length:endIndex-firstIndex},(_,column)=>{
                            const index=firstIndex+column;
                            const item=n[index];
                            return(0,Q.jsx)('div',{
                                'data-fntv-episode-index':index,
                                'data-fntv-episode-current':item.guid===currentGuid,
                                style:{width:\`\${layout.buttonWidth}px\`,height:\`\${layout.buttonHeight}px\`,flexShrink:0},
                                children:(0,Q.jsx)(sh,{...item})
                            },item.guid);
                        })
                    },row.key);
                })
            })
        })
    })});
}`;


export const ORIGINAL_SKIP_SAVE_COMPONENT = "Wg=e=>{let{t}=i(),{infoItem:n,skipEnabled:r,skipConfig:a,setSkipConfig:o}=zg(),s=Hr(a),c=(0,z.useRef)(a),{run:l}=Xe(async e=>(c.current=e,await ve.play.setConfigByItem(e)),{manual:!0,debounceWait:50,onSuccess:()=>{Ue.success(t(`player.skipSettings.saveSuccess`))}});return $e(()=>{if(Nn(s,a))return;let t=Math.ceil(e?.duration??0),n=a.skip_opening??0,r=a.skip_ending??0;n>Af.maxTotalSeconds||r>Af.maxTotalSeconds||n>t||r>t||Nn(c.current,a)||l(a)},[s,a,e?.duration]),{setSkipTimeByType:(e,t)=>{r&&o(r=>({...r,guid:n?.parent_guid??``,[e]:t}))},prevValidSkipConfigRef:c}}";

export const TV_SKIP_SAVE_COMPONENT = `Wg=timing=>{
    const {t}=i();
    const {infoItem,skipEnabled,skipConfig,setSkipConfig}=zg();
    const previous=Hr(skipConfig);
    const previousValid=(0,z.useRef)(skipConfig);
    const failedConfig=(0,z.useRef)(null);
    const feedbackRef=(0,z.useRef)(null);
    const saves=(0,z.useRef)(Promise.resolve());
    const notify=(status,config)=>feedbackRef.current?.dispatchEvent(new CustomEvent('fntv-skip-save-result',{
        bubbles:true,
        detail:{status,opening:config.skip_opening??0,ending:config.skip_ending??0}
    }));
    const {run}=Xe(async config=>{
        previousValid.current=config;
        const request=saves.current.catch(()=>undefined).then(async()=>{
            try{
                const result=await ve.play.setConfigByItem(config);
                if(failedConfig.current&&Nn(failedConfig.current,config))failedConfig.current=null;
                notify('success',config);
                return result;
            }catch(error){
                failedConfig.current=config;
                notify('error',config);
                throw error;
            }
        });
        saves.current=request;
        return request;
    },{manual:true,debounceWait:50,onSuccess:()=>Ue.success(t('player.skipSettings.saveSuccess'))});
    $e(()=>{
        if(Nn(previous,skipConfig))return;
        const duration=Math.ceil(timing?.duration??0);
        const opening=skipConfig.skip_opening??0;
        const ending=skipConfig.skip_ending??0;
        if(opening>Af.maxTotalSeconds||ending>Af.maxTotalSeconds||opening>duration||ending>duration||Nn(previousValid.current,skipConfig))return;
        run(skipConfig);
    },[previous,skipConfig,timing?.duration]);
    return{
        feedbackRef,
        setSkipTimeByType:(type,seconds)=>{
            if(!skipEnabled)return;
            const next={...skipConfig,guid:infoItem?.parent_guid??'',[type]:seconds};
            if(Nn(next,skipConfig)&&failedConfig.current&&Nn(failedConfig.current,next))run(next);
            setSkipConfig(previous=>({...previous,guid:infoItem?.parent_guid??'',[type]:seconds}));
        },
        prevValidSkipConfigRef:previousValid
    };
}`;

const ORIGINAL_SKIP_CONFIG_COMPONENT = "qg=({popperVisible:e})=>{let{t}=i(),{infoItem:n}=zg(),{player:r}=L(),{skipConfig:a,setSkipConfig:o}=zg(),{getSeasonNoTitle:s}=kt(),c=Ug(r),l=Wg(c),{prevValidSkipConfigRef:u}=l,d=(0,z.useMemo)(()=>{if(!n)return``;let e=n?.tv_title;return t(`player.skipSettings.scopeOfEffect`,{tvTitle:e,season:s(n?.season_number)})},[s,n,t]),f=(0,z.useMemo)(()=>{let e=a.skip_opening??0,n=a.skip_ending??0,r=Math.ceil(c?.duration??0),i={[kf.Opening]:{message:``,isError:!1},[kf.Ending]:{message:``,isError:!1}};return e>r&&(i[kf.Opening]={message:t(`player.skipSettings.limit.exceedDuration`),isError:!0}),n>r&&(i[kf.Ending]={message:t(`player.skipSettings.limit.exceedDuration`),isError:!0}),e>Af.maxTotalSeconds&&(i[kf.Opening]={message:t(`player.skipSettings.limit.exceedOpening`,{max:Af.maxTotalMinutes}),isError:!0}),n>Af.maxTotalSeconds&&(i[kf.Ending]={message:t(`player.skipSettings.limit.exceedEnding`,{max:Af.maxTotalMinutes}),isError:!0}),e+n>r&&(i[kf.Opening].message||(i[kf.Opening]={message:t(`player.skipSettings.limit.exceedAll`),isError:!1}),i[kf.Ending].message||(i[kf.Ending]={message:t(`player.skipSettings.limit.exceedAll`),isError:!1})),i},[a.skip_opening,a.skip_ending,c?.duration,t]),p=Hr(e);return(0,z.useEffect)(()=>{p&&!e&&Object.values(f).some(e=>e.isError)&&o(u.current)},[e,p,o,u,f]),(0,Q.jsxs)(`div`,{className:`flex min-h-[270px] flex-col gap-2`,children:[(0,Q.jsx)(Vo,{children:(0,Q.jsxs)(`div`,{className:`flex w-full items-center justify-between`,children:[(0,Q.jsxs)(`div`,{className:`flex flex-col gap-1`,children:[(0,Q.jsx)(I.Paragraph,{strong:!0,className:`!text-lg !leading-lg`,children:t(`player.skipSettings.title`)}),(0,Q.jsx)(I.Paragraph,{type:`secondary`,size:`small`,children:d})]}),(0,Q.jsx)(Vr.MiniButton,{disabled:a.skip_ending===0&&a.skip_opening===0,onClick:()=>{o(e=>({...e,skip_opening:0,skip_ending:0}))},children:t(`player.skipSettings.reset`)},`reset`)]})}),(0,Q.jsx)(Po,{showArrow:!1,isChild:!0,children:(0,Q.jsx)(`div`,{className:`flex w-full flex-col gap-8`,children:Object.values(kf).map(e=>(0,Q.jsx)(Kg,{skipType:e,...c,...l,skipWarning:f[e]},e))})})]})}";

const TV_SKIP_CONFIG_COMPONENT = ORIGINAL_SKIP_CONFIG_COMPONENT.replace(
    "className:`flex min-h-[270px] flex-col gap-2`",
    "ref:l.feedbackRef,\"data-fntv-skip-native-adapter\":\"1\",className:`flex min-h-[270px] flex-col gap-2`",
);

export const ORIGINAL_EPISODE_QUEUE_COMPONENT = "hp=({playlist:e})=>{let{id:t}=r(),n=s(),i=(0,z.useMemo)(()=>{let t=e.filter(e=>pi(e.episodeNumber));return[...e.filter(e=>!pi(e.episodeNumber)),...t]},[e]),{index:a,isLastMedia:o,currentMedia:c}=(0,z.useMemo)(()=>{let e=i.findIndex(e=>e.guid===t);return{index:e,isLastMedia:e===i.length-1,currentMedia:e>0?i[e]:void 0}},[t,i]),l=(0,z.useMemo)(()=>{if(a!==-1&&a!==i.length-1)return a+1},[a,i.length]),u=l?i[l]:void 0,d=u?.guid;return{index:a,isLastMedia:o,currentMedia:c,nextIndex:l,nextMedia:u,nextId:d,onNext:F(()=>{d&&n(`/video/${d}`,{replace:!0})})}}";

export const TV_EPISODE_QUEUE_COMPONENT = ORIGINAL_EPISODE_QUEUE_COMPONENT.replace(
    'return{index:a,isLastMedia:o,currentMedia:c,nextIndex:l',
    'return{previousId:a>0?i[a-1]?.guid:void 0,index:a,isLastMedia:o,currentMedia:c,nextIndex:l',
);

export const ORIGINAL_EPISODE_SHORTCUT_COMPONENT = "Op=()=>{let{t:e}=i(),{temporarySkipDisabled:t,playInfoConfig:n,setIsInitialLoadingState:r}=zn(),{player:a}=L(),o=()=>{if(!a)return;let{duration:e,offsetDuration:t,currentTime:n}=a,r=n+10,i=t||e;r>i&&(r=i),a.seek(r)},s=()=>{a&&a.seek(a.currentTime-10)},c=m(`size-5 cursor-pointer text-lg leading-6`),{parentGuid:l,mediaInfoData:u,isEpisode:d,isVideo:f,playlistVisible:p,playlist:h}=ip(),{isLastMedia:g,currentMedia:_,nextMedia:v,onNext:y}=hp({playlist:h}),b=(0,z.useMemo)(()=>p?!!v:!1,[v,p]),{isCheckingSkipOpening:x}=_p({player:a,mediaInfoData:u}),{isCheckingSkipEnding:S}=sp({isLastMedia:g,currentMedia:_,nextMedia:v,onNext:y,currPlayInfo:u,prevPlayInfo:g?u:void 0});Tp({player:a,mediaInfoData:u,isCheckingSkipOpening:x,isCheckingSkipEnding:S});let C=(0,z.useMemo)(()=>d||f?l?v??_:u?.item:Se(u?.item||{}),[_,d,f,u?.item,v,l]);gp({last:!v,data:C,onNext:y,prevPlayInfo:v?void 0:u});let[w,T]=(0,z.useState)(!0),E=(0,z.useRef)(null),D=F(()=>{if(!a)return;let e=a.duration,r=a.currentTime;E.current&&clearTimeout(E.current),E.current=setTimeout(()=>{n&&jf.isValidEndingSeconds(n.skip_ending)?Math.max(0,e-r)-n.skip_ending>Of.ending&&(t.current=!1):t.current=!1},1e3)});return(0,z.useEffect)(()=>{if(!a)return;let e=()=>{T(!1)},t=()=>{T(!0)},n=()=>{a.currentTime===a.duration?T(!1):T(!0),D()};return a.on(Wa,e),a.on(bn,t),a.on(Nr,n),()=>{a.off(Wa,e),a.off(bn,t),a.off(Nr,n)}},[a]),(0,Q.jsxs)(`div`,{className:`relative flex h-full items-center gap-4`,children:[(0,Q.jsx)(`div`,{}),w&&(0,Q.jsxs)(Q.Fragment,{children:[(0,Q.jsx)(Ef,{content:e(`player.fastForward.rewind10Seconds`),position:`top`,children:(0,Q.jsx)(wf,{onClick:s,children:(0,Q.jsx)(bt,{className:c})})}),(0,Q.jsx)(Ef,{content:e(`player.fastForward.fastForward10Seconds`),position:`top`,children:(0,Q.jsx)(wf,{onClick:o,children:(0,Q.jsx)(ut,{className:c})})})]}),b&&(0,Q.jsx)(Tf,{className:`pointer-events-none !rounded-[14px]`,style:{cursor:`default`,boxShadow:`0px 4px 4px 0px rgba(0, 0, 0, 0.25)`,backdropFilter:`blur(4px)`},popperChildren:(0,Q.jsx)(Dp,{data:v,onNext:y}),children:(0,Q.jsx)(`div`,{className:`flex h-full items-center`,children:(0,Q.jsx)(wf,{onClick:()=>{Aa(),a?.pause();let{hls:e}=Bo(a);e&&e.stopLoad(),r(!0),y()},children:(0,Q.jsx)(ot,{className:c})})})})]})}";

function episodeShortcutHook(selectEpisode: 'oh' | 'ch'): string {
    return `useFntvEpisodeShortcut=(previousId,nextId,loading,visible)=>{
    const previous=${selectEpisode}(previousId).onClick;
    const next=${selectEpisode}(nextId).onClick;
    const rootRef=z.useRef(null);
    const latest=z.useRef(null);
    (0,z.useLayoutEffect)(()=>{
        latest.current={previousId,nextId,loading,visible,previous,next};
    });
    (0,z.useLayoutEffect)(()=>{
        const handle=event=>{
            const direction=event.detail;
            if(event.defaultPrevented||!event.cancelable||(direction!=='previous'&&direction!=='next'))return;
            const state=latest.current;
            if(!state||state.loading||!state.visible||!rootRef.current?.isConnected)return;
            const guid=direction==='previous'?state.previousId:state.nextId;
            if(!guid)return;
            event.preventDefault();
            const activate=direction==='previous'?state.previous:state.next;
            activate();
        };
        document.addEventListener('fntv-player-episode-shortcut',handle);
        return()=>{
            document.removeEventListener('fntv-player-episode-shortcut',handle);
            latest.current=null;
        };
    },[]);
    return rootRef;
}`;
}

export const TV_EPISODE_SHORTCUT_HOOK = episodeShortcutHook('oh');

export const TV_EPISODE_SHORTCUT_COMPONENT = TV_EPISODE_SHORTCUT_HOOK + ',' + ORIGINAL_EPISODE_SHORTCUT_COMPONENT
    .replace('playlistVisible:p,playlist:h}=ip()', 'playlistVisible:p,playlist:h,loading:fntvPlaylistLoading}=ip()')
    .replace('nextMedia:v,onNext:y}=hp({playlist:h}),b=',
        'nextMedia:v,onNext:y,previousId:fntvPreviousId,nextId:fntvNextId}=hp({playlist:h}),fntvEpisodeShortcutRoot=useFntvEpisodeShortcut(fntvPreviousId,fntvNextId,fntvPlaylistLoading,p),b=')
    .replace('className:`relative flex h-full items-center gap-4`,children:',
        'ref:fntvEpisodeShortcutRoot,"data-fntv-player-episode-shortcuts":"1",className:`relative flex h-full items-center gap-4`,children:');

// In 0.9.9 _p owns the sorted queue, op reads its store and ch is the
// selection hook used by the native episode buttons. Keep autoplay on onNext.
function patchEpisodeShortcuts099(source: string): string | null {
    const queue = 'return{index:a,isLastMedia:o,currentMedia:s,nextIndex:l,nextMedia:u,nextId:d';
    const controls = 'Ap=()=>{let{t:e}=i(),{temporarySkipDisabled:t,playInfoConfig:n,setIsInitialLoadingState:r}=Ln()';
    const playlist = 'playlistVisible:p,playlist:h}=op(),{isLastMedia:g,currentMedia:_,nextMedia:v,onNext:y}=_p({playlist:h})';
    const root = 'className:`relative flex h-full items-center gap-4`,children:[(0,Q.jsx)(`div`,{}),w&&';
    const selection = 'lh=({guid:e,episodeNumber:t,watched:n})=>{let{id:i}=r(),a=i===e,{onClick:o}=ch(e)';
    for (const anchor of [queue, controls, playlist, root, selection]) {
        const offset = source.indexOf(anchor);
        if (offset < 0 || source.indexOf(anchor, offset + 1) >= 0) return null;
    }
    return source
        .replace(queue, queue.replace('return{', 'return{previousId:a>0?i[a-1]?.guid:void 0,'))
        .replace(controls, episodeShortcutHook('ch') + ',' + controls)
        .replace(playlist, 'playlistVisible:p,playlist:h,loading:fntvPlaylistLoading}=op(),'
            + '{isLastMedia:g,currentMedia:_,nextMedia:v,onNext:y,previousId:fntvPreviousId,nextId:fntvNextId}=_p({playlist:h}),'
            + 'fntvEpisodeShortcutRoot=useFntvEpisodeShortcut(fntvPreviousId,fntvNextId,fntvPlaylistLoading,p)')
        .replace(root, 'ref:fntvEpisodeShortcutRoot,"data-fntv-player-episode-shortcuts":"1",' + root);
}

export function patchTvPlayerModule(source: string): string | null {
    const digest = createHash('sha256').update(source).digest('hex');
    if (digest === PLAYER_099_SHA256) return patchEpisodeShortcuts099(source);
    if (digest === SCROLL_SHA256) {
        const offset = source.indexOf(ORIGINAL_SCROLL_LISTENER_COMPONENT);
        if (offset < 0 || source.indexOf(ORIGINAL_SCROLL_LISTENER_COMPONENT, offset + 1) >= 0) return null;
        return source.replace(ORIGINAL_SCROLL_LISTENER_COMPONENT, TV_SCROLL_LISTENER_COMPONENT);
    }
    if (digest === SHARED_SHA256) {
        for (const original of [ORIGINAL_SHARED_POPPER_COMPONENT, ORIGINAL_HLS_FRAGMENT_SELECTION]) {
            const offset = source.indexOf(original);
            if (offset < 0 || source.indexOf(original, offset + 1) >= 0) return null;
        }
        return source.replace(ORIGINAL_SHARED_POPPER_COMPONENT, TV_SHARED_POPPER_COMPONENT)
            .replace(ORIGINAL_HLS_FRAGMENT_SELECTION, TV_HLS_FRAGMENT_SELECTION);
    }
    if (digest !== ORIGINAL_SHA256) return null;
    const components = [
        [ORIGINAL_EPISODE_QUEUE_COMPONENT, TV_EPISODE_QUEUE_COMPONENT],
        [ORIGINAL_EPISODE_SHORTCUT_COMPONENT, TV_EPISODE_SHORTCUT_COMPONENT],
        [ORIGINAL_SKIP_SAVE_COMPONENT, TV_SKIP_SAVE_COMPONENT],
        [ORIGINAL_SKIP_CONFIG_COMPONENT, TV_SKIP_CONFIG_COMPONENT],
        [ORIGINAL_EPISODE_NUMBER_COMPONENT, TV_EPISODE_NUMBER_COMPONENT],
        [ORIGINAL_QUALITY_COMPONENT, TV_QUALITY_COMPONENT],
        [ORIGINAL_ADVANCED_QUALITY_COMPONENT, TV_ADVANCED_QUALITY_COMPONENT],
        [ORIGINAL_DIRECT_QUALITY_COMPONENT, TV_DIRECT_QUALITY_COMPONENT],
        [ORIGINAL_SUBTITLE_COMPONENT, TV_SUBTITLE_COMPONENT],
    ];
    for (const [original] of components) {
        const index = source.indexOf(original);
        if (index < 0 || source.indexOf(original, index + 1) >= 0) return null;
    }
    const offset = source.indexOf(ORIGINAL_SETTINGS_COMPONENT);
    if (offset < 0 || source.indexOf(ORIGINAL_SETTINGS_COMPONENT, offset + 1) >= 0) return null;
    const popperOffset = source.indexOf(ORIGINAL_PLAYER_POPPER_COMPONENT);
    if (popperOffset < 0 || source.indexOf(ORIGINAL_PLAYER_POPPER_COMPONENT, popperOffset + 1) >= 0) return null;
    const speedOffset = source.indexOf(ORIGINAL_SPEED_DROPDOWN_COMPONENT);
    if (speedOffset < 0 || source.indexOf(ORIGINAL_SPEED_DROPDOWN_COMPONENT, speedOffset + 1) >= 0) return null;
    let patched = source;
    for (const [original, replacement] of components) patched = patched.replace(original, replacement);
    return patched.replace(ORIGINAL_SETTINGS_COMPONENT, TV_SETTINGS_COMPONENT)
        .replace(ORIGINAL_PLAYER_POPPER_COMPONENT, TV_PLAYER_POPPER_COMPONENT)
        .replace(ORIGINAL_SPEED_DROPDOWN_COMPONENT, TV_SPEED_DROPDOWN_COMPONENT);
}
