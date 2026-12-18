import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkServerHealth, resolveHealthUrl, SERVER_STARTUP_TIMEOUT_MS, waitForServer } from './serverHealth'

describe('disponibilidade do servidor', () => {
  afterEach(() => vi.useRealTimers())
  it('consulta via Vercel no domínio publicado e preserva endpoints dos outros ambientes', () => {
    const server = 'https://bancoimobiliarioonline.onrender.com'
    const site = 'https://bantec.vercel.app'
    expect(resolveHealthUrl(server, site)).toBe(`${site}/api/room-health`)
    expect(resolveHealthUrl('ws://localhost:2567', site)).toBe('http://localhost:2567/health')
    expect(resolveHealthUrl(server, 'http://localhost:5173')).toBe(`${server}/health`)
  })
  it('confirma apenas uma resposta válida do servidor de salas', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'ok' }) })
    expect(await checkServerHealth('https://salas.example/', new AbortController().signal, fetcher)).toBe(true)
    expect(fetcher).toHaveBeenCalledWith('https://salas.example/health', expect.objectContaining({ cache: 'no-store' }))
    expect(await checkServerHealth('https://salas.example', new AbortController().signal, vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))).toBe(false)
  })

  it('trata erro HTTP, interrupção e resposta inválida como inacessível', async () => {
    const signal = new AbortController().signal
    expect(await checkServerHealth('http://localhost:2567', signal, vi.fn().mockResolvedValue({ ok: false }))).toBe(false)
    expect(await checkServerHealth('http://localhost:2567', signal, vi.fn().mockRejectedValue(new Error('offline')))).toBe(false)
    expect(await checkServerHealth('http://localhost:2567', signal, vi.fn().mockResolvedValue({ ok: true, json: async () => { throw new Error('bad json') } }))).toBe(false)
  })

  it('aguarda respostas de hibernação e só prossegue quando o servidor acorda', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn().mockResolvedValue({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new Error('página de inicialização') } })
    const onWaiting = vi.fn()
    const ready = waitForServer('https://salas.example', new AbortController().signal, onWaiting, fetcher)
    await vi.advanceTimersByTimeAsync(45_000)
    expect(onWaiting).toHaveBeenCalled()
    fetcher.mockResolvedValue({ ok: true, json: async () => ({ status: 'ok' }) })
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await ready).toBe(true)
  })

  it('encerra a espera se continuar indisponível por 90 segundos', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn().mockResolvedValue({ ok: false })
    const ready = waitForServer('https://salas.example', new AbortController().signal, vi.fn(), fetcher)
    await vi.advanceTimersByTimeAsync(SERVER_STARTUP_TIMEOUT_MS)
    expect(await ready).toBe(false)
  })

  it('não inicia novas consultas depois de um cancelamento', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fetcher = vi.fn().mockResolvedValue({ ok: false })
    const ready = waitForServer('https://salas.example', controller.signal, vi.fn(), fetcher)
    await vi.advanceTimersByTimeAsync(1)
    controller.abort()
    await vi.advanceTimersByTimeAsync(3_000)
    expect(await ready).toBe(false)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
