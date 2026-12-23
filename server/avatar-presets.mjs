// Keep codes 0–8 for profiles created with previous versions.
// Gallery images start at 9. Personal uploads use -1.
export const presets = [
  [0, 'Kholt', 'kholt'],
  [1, 'Keitwo', 'keitwo'],
  [2, 'D4rth', 'd4rth'],
  [3, 'Angee', 'angee'],
  [4, 'FrEZ', 'frez'],
  [5, 'Bobby Likera', 'bobby-likera'],
  [6, 'Makuns', 'makuns'],
  [7, 'KennyS', 'kennys'],
  [8, 'Anderson White', 'anderson-white'],
  [-2, 'Simas', 'simas'],
  [-6, 'Tacdazin', 'tacdazin'],
  [-7, 'Tiao', 'tiao'],
  [-3, 'Nego Bam', 'nego-bam'],
  [-4, 'Blue Pen', 'blue-pen'],
  [-5, 'Cachorro Resenhax', 'cachorro-resenhax'],
  [-8, 'Cachorro Ouvido', 'cachorro-ouvido'],
  [-9, 'Bora Bill', 'bora-bill'],
  [-10, 'Mario Games', 'mario-games'],
  [-11, 'Ronaldinho', 'ronaldinho'],
  [-12, 'Mago', 'mago'],
  [-13, 'Mario Gomes', 'mario-gomes'],
  [-14, 'Ralph Quevedo', 'ralph-quevedo'],
  [-15, 'Zoio de Gato', 'zoio-de-gato'],
  [-16, 'Carlinhos', 'carlinhos'],
  [-17, 'Davi Brito', 'davi-brito'],
  [-18, 'Indo Ali', 'indo-ali'],
  [-19, 'yNilo', 'ynilo'],
  [-20, '1155 do et', '1155-do-et'],
  [-21, 'Rica Games', 'rica-games'],
  [-22, 'Davy Jones', 'davy-jones'],
  [-23, 'Clovis', 'clovis'],
  [-24, 'Vinicius Silva', 'vinicius-silva'],
  [-25, 'Raulzito', 'raulzito'],
].map(([avatar, label, slug]) => ({avatar, label, src:'/avatars/'+slug+'.png'}))

const byCode = new Map(presets.map(preset => [preset.avatar, preset]))
export const defaultAvatar = presets[0]
export const getPreset = code => byCode.get(code)
