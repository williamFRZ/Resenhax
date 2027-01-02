import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

const STORAGE_KEY = 'resenhax-theme'
const THEME_COLORS = {
  light: '#bce8ff',
  dark: '#071728',
}

function getStoredTheme() {
  try {
    const desktop=window.brasa?.themePreference?.()
    if(desktop==='light' || desktop==='dark')return desktop
    const saved = localStorage.getItem(STORAGE_KEY)
    if(saved==='light' || saved==='dark'){
      window.brasa?.themePreference?.(saved)
      return saved
    }
    return 'light'
  } catch {
    return 'light'
  }
}

function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light'
  const root = document.documentElement
  root.dataset.theme = next
  root.style.colorScheme = next
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', THEME_COLORS[next])
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {}
}

// Apply stored theme before initial React mount to avoid flicker.
const initialTheme=getStoredTheme()
applyTheme(initialTheme)

export function useTheme() {
  const [theme, setTheme] = useState(initialTheme)
  const activeTransition = useRef(null)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  function selectTheme(next) {
    if(next===theme && !activeTransition.current)return
    window.brasa?.themePreference?.(next)
    if (typeof document.startViewTransition !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      activeTransition.current?.skipTransition()
      applyTheme(next)
      setTheme(next)
      return
    }
    try {
      activeTransition.current?.skipTransition?.()
    } catch {}
    document.documentElement.dataset.themeSweep = next
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        applyTheme(next)
        setTheme(next)
      })
    })
    activeTransition.current = transition
    function clearTransition() {
      if (activeTransition.current === transition) {
        activeTransition.current = null
        delete document.documentElement.dataset.themeSweep
      }
    }
    transition.finished.then(clearTransition,clearTransition)
  }

  return [theme, ()=>selectTheme(theme==='dark'?'light':'dark'), selectTheme]
}
