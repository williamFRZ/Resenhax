const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('brasa',{
  globalSideButtons: process.platform==='win32',
  deviceKey: () => ipcRenderer.invoke('device-key'),
  soundSettings: (value) => ipcRenderer.invoke('sound-settings',value),
  playbackVolume: (kind,value) => ipcRenderer.invoke('playback-volume',kind,value),
  audioDevices: (value) => ipcRenderer.invoke('audio-devices',value),
  shortcuts: (keys) => ipcRenderer.invoke('shortcuts',keys),
  captureShortcuts: (active) => ipcRenderer.invoke('capture-shortcuts',active),
  themePreference: (value) => ipcRenderer.sendSync('theme-preference',value),
  updateStatus: () => ipcRenderer.invoke('update-status'),
  setUpdateCall: (value) => ipcRenderer.send('update-call',value),
  takeUpdateCall: (member) => ipcRenderer.invoke('take-update-call',member),
  installUpdate: (dark) => ipcRenderer.invoke('install-update',dark),
  onUpdateStatus: (fn) => {
    const listener=(_event,state)=>fn(state)
    ipcRenderer.on('update-status',listener)
    return ()=>ipcRenderer.removeListener('update-status',listener)
  },
  onConfirmation: (fn) => {
    const listener=(_event,options)=>fn(options)
    const dismiss=()=>fn(null)
    ipcRenderer.on('confirmation-request',listener)
    ipcRenderer.on('confirmation-dismiss',dismiss)
    return ()=>{ipcRenderer.removeListener('confirmation-request',listener);ipcRenderer.removeListener('confirmation-dismiss',dismiss)}
  },
  confirm: (accepted) => ipcRenderer.send('confirmation-result',accepted),
  onScreenChoice: (fn) => {
    const listener = (_event, options, current) => fn(options, current)
    const dismiss = () => fn(null)
    ipcRenderer.on('screen-choice',listener)
    ipcRenderer.on('screen-choice-dismiss',dismiss)
    return () => { ipcRenderer.removeListener('screen-choice',listener); ipcRenderer.removeListener('screen-choice-dismiss',dismiss) }
  },
  screenShareInfo: () => ipcRenderer.invoke('screen-share-info'),
  screenAudioApps: () => ipcRenderer.invoke('screen-audio-apps'),
  selectScreenAudio: (ids) => ipcRenderer.invoke('screen-audio-selection',ids),
  screenAudio: (reuse) => ipcRenderer.invoke('screen-audio',reuse),
  onScreenPcm: (fn) => {
    const listener=(_event,bytes,source)=>fn(bytes,source)
    ipcRenderer.on('screen-audio-pcm',listener)
    return ()=>ipcRenderer.removeListener('screen-audio-pcm',listener)
  },
  chooseScreen: (id,withAudio,pids) => ipcRenderer.send('screen-choice-result',id,withAudio,pids),
  onMute: (fn) => {
    const listener = (_event,action) => fn(action)
    ipcRenderer.on('mute',listener)
    return () => ipcRenderer.removeListener('mute',listener)
  }
})
