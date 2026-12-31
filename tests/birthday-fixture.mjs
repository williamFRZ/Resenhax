
export async function completeBirthday(page,{month,day}={}) {
  const today=await page.evaluate(async()=> (await (await fetch('/api/birthdays')).json()).day)
  const [,currentMonth]=today.split('-').map(Number)
  await page.getByLabel('Mês',{exact:true}).selectOption(String(month ?? currentMonth%12+1))
  await page.getByLabel('Dia',{exact:true}).selectOption(String(day ?? 1))
  await page.getByRole('button',{name:'Salvar e entrar',exact:true}).click()
  await page.locator('.account').waitFor()
}
