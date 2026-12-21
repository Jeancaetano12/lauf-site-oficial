import { fireEvent, render, screen } from '@testing-library/react'
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type InitialEntry,
  type Location,
} from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { useAuth } from '../context/AuthContext'
import ProtectedRoute from './ProtectedRoute'

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}))

interface LoginLocationState {
  from?: Location
}

function TelaLoginComEstado() {
  const location = useLocation()
  const navigate = useNavigate()
  const state = location.state as LoginLocationState | null

  return (
    <div>
      <span>Tela de Login</span>
      <span data-testid="from-pathname">{state?.from?.pathname ?? ''}</span>
      <span data-testid="from-search">{state?.from?.search ?? ''}</span>
      <button type="button" onClick={() => navigate(-1)}>
        Voltar
      </button>
    </div>
  )
}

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

function renderProtectedRoute(
  initialEntries: InitialEntry | InitialEntry[] = '/aulas',
  initialIndex?: number,
) {
  const entries = Array.isArray(initialEntries)
    ? initialEntries
    : [initialEntries]

  return render(
    <MemoryRouter
      initialEntries={entries}
      initialIndex={initialIndex ?? entries.length - 1}
    >
      <Routes>
        <Route path="/publica" element={<div>Página Pública</div>} />
        <Route path="/login" element={<TelaLoginComEstado />} />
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

  it('preserva location.state.from com pathname e search e substitui o histórico ao redirecionar para /login', () => {
    mockAuthState({ isAuthenticated: false, isLoading: false })

    renderProtectedRoute(['/publica', '/aulas?filtro=hoje'], 1)

    expect(screen.getByText('Tela de Login')).toBeInTheDocument()
    expect(screen.queryByText('Conteúdo Protegido')).not.toBeInTheDocument()
    expect(screen.getByTestId('from-pathname')).toHaveTextContent('/aulas')
    expect(screen.getByTestId('from-search')).toHaveTextContent('?filtro=hoje')

    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))

    expect(screen.getByText('Página Pública')).toBeInTheDocument()
    expect(screen.queryByText('Tela de Login')).not.toBeInTheDocument()
  })
})
