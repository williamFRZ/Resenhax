const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('brasa',{
  youtubePlayer: (url) => ipcRenderer.invoke('youtube-player',url),
  youtubeRoom: (room,track,open=false) => ipcRenderer.invoke('youtube-room',room,track,open),
  onYoutubeRoomAction: (fn) => {
    const listener=(_event,action)=>fn(action)
    ipcRenderer.on('youtube-room-action',listener)
    return ()=>ipcRenderer.removeListener('youtube-room-action',listener)
  },
  archiveNow: () => ipcRenderer.invoke('archive-now'),
  archiveFolder: () => ipcRenderer.invoke('archive-folder'),
  hostBackup: () => ipcRenderer.invoke('host-backup'),
  hostStartup: (value) => ipcRenderer.invoke('host-startup',value),
  deviceKey: () => ipcRenderer.invoke('device-key'),
  soundSettings: (value) => ipcRenderer.invoke('sound-settings',value),
  playbackVolume: (kind,value) => ipcRenderer.invoke('playback-volume',kind,value),
  audioDevices: (value) => ipcRenderer.invoke('audio-devices',value),
  shortcuts: (keys) => ipcRenderer.invoke('shortcuts',keys),
  captureShortcuts: (active) => ipcRenderer.invoke('capture-shortcuts',active),
  recentServer: () => ipcRenderer.invoke('recent-server'),
  themePreference: (value) => ipcRenderer.sendSync('theme-preference',value),
  hostName: (name) => ipcRenderer.invoke('host-name',name),
  discoverVpn: (target) => ipcRenderer.invoke('vpn-discover',target),
  vpnLobby: () => ipcRenderer.invoke('vpn-lobby'),
  returnToVpn: () => ipcRenderer.invoke('vpn-return'),
  updateStatus: () => ipcRenderer.invoke('update-status'),
  installUpdate: (dark) => ipcRenderer.invoke('install-update',dark),
  onUpdateStatus: (fn) => {
    const listener=(_event,state)=>fn(state)
    ipcRenderer.on('update-status',listener)
    return ()=>ipcRenderer.removeListener('update-status',listener)
  },
  change: (address) => ipcRenderer.invoke('select-server', address),
  onConfirmation: (fn) => {
    const listener=(_event,options)=>fn(options)
    const dismiss=()=>fn(null)
    ipcRenderer.on('confirmation-request',listener)
    ipcRenderer.on('confirmation-dismiss',dismiss)
    return ()=>{ipcRenderer.removeListener('confirmation-request',listener);ipcRenderer.removeListener('confirmation-dismiss',dismiss)}
  },
  confirm: (accepted) => ipcRenderer.send('confirmation-result',accepted),
  onScreenChoice: (fn) => {
    const listener = (_event, options) => fn(options)
    const dismiss = () => fn(null)
    ipcRenderer.on('screen-choice',listener)
    ipcRenderer.on('screen-choice-dismiss',dismiss)
    return () => { ipcRenderer.removeListener('screen-choice',listener); ipcRenderer.removeListener('screen-choice-dismiss',dismiss) }
  },
  screenShareInfo: () => ipcRenderer.invoke('screen-share-info'),
  screenAudio: (reuse) => ipcRenderer.invoke('screen-audio',reuse),
  onScreenPcm: (fn) => {
    const listener=(_event,bytes)=>fn(bytes)
    ipcRenderer.on('screen-audio-pcm',listener)
    return ()=>ipcRenderer.removeListener('screen-audio-pcm',listener)
  },
  chooseScreen: (id,withAudio) => ipcRenderer.send('screen-choice-result',id,withAudio),
  onMute: (fn) => {
    const listener = (_event,action) => fn(action)
    ipcRenderer.on('mute',listener)
    return () => ipcRenderer.removeListener('mute',listener)
  }
})
