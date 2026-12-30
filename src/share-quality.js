const resolutions={
  '480p':{width:854,height:480,bitrate:1200000},
  '720p':{width:1280,height:720,bitrate:2500000},
  '1080p':{width:1920,height:1080,bitrate:4000000},
  '1440p':{width:2560,height:1440,bitrate:5000000},
  '2160p':{width:3840,height:2160,bitrate:6000000}
}
export const shareResolutions=Object.keys(resolutions)
export const shareFrameRates=[15,30,45,60]
export const defaultShareQuality='1080p30'

export function shareQuality(id) {
  const [,resolution,rate]=/^(480p|720p|1080p|1440p|2160p)(15|30|45|60)$/.exec(id)
    ?? ['', '1080p', '30']
  const {width,height,bitrate}=resolutions[resolution]
  const frameRate=Number(rate)
  const maxBitrate=Math.round(bitrate*(0.375+frameRate/48))
  return {
    resolution, width, height, frameRate,
    capture:{width:{ideal:width,max:width},height:{ideal:height,max:height},frameRate:{ideal:frameRate,max:frameRate}},
    contentHint:frameRate>=30?'motion':'detail',
    publish:{
      screenShareEncoding:{maxBitrate,maxFramerate:frameRate},
      degradationPreference:frameRate>=30?'maintain-framerate':'balanced'
    }
  }
}

export async function applyShareQuality(publication,preset) {
  const track=publication.track
  const video=track.mediaStreamTrack
  await video.applyConstraints(preset.capture)
  video.contentHint=preset.contentHint
  const sender=track.sender
  const params=sender?.getParameters()
  if(params?.encodings.length){
    const {maxBitrate,maxFramerate}=preset.publish.screenShareEncoding
    for(const encoding of params.encodings){
      const scale=encoding.scaleResolutionDownBy ?? 1
      encoding.maxBitrate=Math.round(maxBitrate/(scale*scale))
      encoding.maxFramerate=maxFramerate
    }
    await sender.setParameters(params)
  }
  await track.setDegradationPreference(preset.publish.degradationPreference)
  track.publishOptions={...track.publishOptions,...preset.publish}
  publication.options={...publication.options,...preset.publish}
}
