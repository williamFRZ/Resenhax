export const maxVoiceBytes=768*1024
export const maxAttachmentBytes=10*1024*1024
export const attachmentExtensions=['pdf','doc','docx','odt','xls','xlsx','ods','ppt','pptx','odp','txt','csv','md','json','zip','rar','7z','tar','gz']
export function validAttachmentName(name) {
  return typeof name==='string' && name.length<=170 && !/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name) &&
    attachmentExtensions.includes(/\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase())
}
