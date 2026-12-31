import React,{useSyncExternalStore} from 'react'
import {soundSettings,subscribeSounds,updateSounds} from './sounds'

export function SoundSettings() {
  const settings=useSyncExternalStore(subscribeSounds,soundSettings)
  return <div className="stack sound-options">
    <label><input type="checkbox" checked={settings.enabled} onChange={e=>updateSounds({enabled:e.target.checked})}/> Ativar sons do aplicativo</label>
    <fieldset disabled={!settings.enabled}>
      <label><input type="checkbox" checked={settings.calls} onChange={e=>updateSounds({calls:e.target.checked})}/> Avisos de chamada e transmissão</label>
    </fieldset>
  </div>
}
