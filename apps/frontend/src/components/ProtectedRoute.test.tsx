import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { useAuth } from '../context/AuthContext'
import ProtectedRoute from './ProtectedRoute'

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}))

function mockAuthState(overrides: Partial<ReturnType<typeof useAuth>> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
    logoff: vi.fn(),
    updateUser: vi.fn(),
    concluirCadastro: vi.fn(),
    solicitarRecuperacaoSenha: vi.fn(),
    redefinirSenha: vi.fn(),
    ...overrides,
  })
}

function renderProtectedRoute(initialEntry = '/aulas') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<div>Tela de Login</div>} />
        <Route
          path="/aulas"
          element={
            <ProtectedRoute>
              <div>Conteúdo Protegido</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute', () => {
  it('renderiza o conteúdo protegido quando o usuário está autenticado', () => {
    mockAuthState({ isAuthenticated: true, isLoading: false })

    renderProtectedRoute()

    expect(screen.getByText('Conteúdo Protegido')).toBeInTheDocument()
    expect(screen.queryByText('Tela de Login')).not.toBeInTheDocument()
  })

  it('redireciona para /login quando o usuário não está autenticado', () => {
    mockAuthState({ isAuthenticated: false, isLoading: false })

    renderProtectedRoute()

    expect(screen.getByText('Tela de Login')).toBeInTheDocument()
    expect(screen.queryByText('Conteúdo Protegido')).not.toBeInTheDocument()
  })

  it('exibe estado de carregamento enquanto valida a sessão', () => {
    mockAuthState({ isAuthenticated: false, isLoading: true })

    const { container } = renderProtectedRoute()

    expect(screen.queryByText('Conteúdo Protegido')).not.toBeInTheDocument()
    expect(screen.queryByText('Tela de Login')).not.toBeInTheDocument()
    expect(container.querySelector('.animate-spin')).toBeInTheDocument()
  })
})
