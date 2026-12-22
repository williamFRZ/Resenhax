const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('brasa',{
  change: (address) => ipcRenderer.invoke('select-server', address),
  onMute: (fn) => {
    const listener = () => fn()
    ipcRenderer.on('mute',listener)
    return () => ipcRenderer.removeListener('mute',listener)
  }
})
