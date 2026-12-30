import React,{useSyncExternalStore} from 'react'
import {soundSettings,subscribeSounds,updateSounds,playSound} from './sounds'

export function SoundSettings() {
  const settings=useSyncExternalStore(subscribeSounds,soundSettings)
  const silent=!settings.enabled || settings.volume===0
  return <div className="stack sound-options">
    <p>Ajuste o volume dos avisos de chamada e de transmissão.</p>
    <label><input type="checkbox" checked={settings.enabled} onChange={e=>updateSounds({enabled:e.target.checked})}/> Ativar sons do aplicativo</label>
    <fieldset disabled={!settings.enabled}>
      <label><input type="checkbox" checked={settings.calls} onChange={e=>updateSounds({calls:e.target.checked})}/> Avisos de chamada e transmissão</label>
      <label>Volume dos sons <output>{Math.round(settings.volume*100)}%</output>
        <input aria-label="Volume dos sons" type="range" min="0" max="100" value={Math.round(settings.volume*100)} onChange={e=>updateSounds({volume:Number(e.target.value)/100})}/>
      </label>
      <div className="sound-previews">
        {[['join','Testar entrada'],['leave','Testar saída'],
          ['shareStart','Testar início da transmissão'],['shareStop','Testar fim da transmissão'],
          ['micMute','Testar microfone mutado'],['micUnmute','Testar microfone reativado']].map(([kind,label])=>
          <button key={kind} type="button" className="btn secondary" disabled={silent} onClick={()=>playSound(kind,{preview:true})}>{label}</button>)}
      </div>
    </fieldset>
    <small>Os avisos ficam silenciosos quando você silencia o áudio da chamada.</small>
  </div>
}
