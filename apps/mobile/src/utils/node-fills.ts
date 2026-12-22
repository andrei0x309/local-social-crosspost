const nodeWindow = window as Window & {
  global: Window
  process: { env: { DEBUG: undefined } }
}
nodeWindow.global = window
nodeWindow.process = {
  env: { DEBUG: undefined },
}
