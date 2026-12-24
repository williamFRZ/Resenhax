import { readFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'

const artwork = readFileSync(new URL('../public/resenhax.png', import.meta.url)).toString('base64')
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">'+
  '<image width="256" height="256" href="data:image/png;base64,' + artwork + '"/></svg>'

export function renderIcon(size) {
  return new Resvg(svg,{fitTo:{mode:'width',value:size}}).render().asPng()
}
