import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  FiAlertCircle,
  FiAlertTriangle,
  FiCheckCircle,
  FiLoader,
  FiLogOut,
  FiRefreshCw,
  FiShield,
  FiUser,
} from 'react-icons/fi';
import { Cargo, Curso, Genero } from '@lauf/shared';
import ModalConfirmacao from '../components/ModalConfirmacao';
import ModalConfirmarSaida from '../components/ModalConfirmarSaida';
import { type AtualizarPerfilPayload, usePerfil } from '../hooks/usePerfil';
import { formatarGenero, formatarNomeCurso } from '../utils/formatters';

const NOME_REGEX =
  /^\s*(?!([A-Za-zÀ-ÿ])\1+\s*$)[A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)*\s*$/;
const TELEFONE_REGEX = /^(?!(\d)\1+$)([1-9]{2})(9\d{8})$/;

const CARGO_LABELS: Record<Cargo, string> = {
  [Cargo.ALUNO]: 'Aluno',
  [Cargo.PROFESSOR]: 'Professor',
  [Cargo.MONITOR]: 'Monitor',
  [Cargo.COORDENADOR]: 'Coordenador',
};

interface PerfilFormDraft {
  nome: string;
  telefone: string;
  curso: Curso;
  genero: Genero;
}

type FormField = keyof PerfilFormDraft;
type FormFieldErrors = Partial<Record<FormField, string>>;

function aplicarMascaraTelefone(valor: string): string {
  const digits = valor.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 7) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function validarFormularioPerfil(values: PerfilFormDraft): FormFieldErrors {
  const errors: FormFieldErrors = {};
  const nomeTrimmed = values.nome.trim();
  const telefoneDigitos = values.telefone.replace(/\D/g, '');

  if (!nomeTrimmed) {
    errors.nome = 'O nome completo é obrigatório.';
  } else if (!NOME_REGEX.test(nomeTrimmed)) {
    errors.nome =
      'O nome deve conter apenas letras e espaços, sem repetição de uma única letra.';
  }

  if (!telefoneDigitos) {
    errors.telefone = 'O telefone é obrigatório.';
  } else if (
    telefoneDigitos.length !== 11 ||
    !TELEFONE_REGEX.test(telefoneDigitos)
  ) {
    errors.telefone =
      'Informe um telefone válido com 11 dígitos no formato DDD + 9xxxxxxxx.';
  }

  if (!Object.values(Curso).includes(values.curso)) {
    errors.curso = 'Selecione um curso válido.';
  }

  if (!Object.values(Genero).includes(values.genero)) {
    errors.genero = 'Selecione um gênero válido.';
  }

  return errors;
}

export default function Perfil() {
  const {
    perfil,
    isLoading,
    isFetching,
    isError,
    queryError,
    isSaving,
    updateError,
    isConflictError,
    refetch,
    atualizarPerfil,
    resetUpdateError,
    sair,
    encerrarTodasSessoes,
  } = usePerfil();

  const [draft, setDraft] = useState<Partial<PerfilFormDraft>>({});
  const [fieldErrors, setFieldErrors] = useState<FormFieldErrors>({});
  const [formErrorSummary, setFormErrorSummary] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isLoggingOff, setIsLoggingOff] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLogoffModalOpen, setIsLogoffModalOpen] = useState(false);

  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const triggerLogoutRef = useRef<HTMLButtonElement | null>(null);
  const triggerLogoffRef = useRef<HTMLButtonElement | null>(null);

  const nome = draft.nome ?? perfil?.nome ?? '';
  const telefone =
    draft.telefone ?? (perfil ? aplicarMascaraTelefone(perfil.telefone) : '');
  const curso = draft.curso ?? perfil?.curso ?? Curso.ENGENHARIA_DA_COMPUTACAO;
  const genero = draft.genero ?? perfil?.genero ?? Genero.PREFIRO_NAO_INFORMAR;

  const diffPayload: AtualizarPerfilPayload = {};
  if (perfil) {
    const nomeTrimmed = nome.trim();
    if (nomeTrimmed !== perfil.nome) {
      diffPayload.nome = nomeTrimmed;
    }

    const telefoneDigitos = telefone.replace(/\D/g, '');
    if (telefoneDigitos !== perfil.telefone) {
      diffPayload.telefone = telefoneDigitos;
    }

    if (curso !== perfil.curso) {
      diffPayload.curso = curso;
    }

    if (genero !== perfil.genero) {
      diffPayload.genero = genero;
    }
  }

  const isDirty = Object.keys(diffPayload).length > 0;
  const activeErrorSummary = formErrorSummary ?? updateError;
  const telefoneError =
    fieldErrors.telefone ??
    (isConflictError
      ? (updateError ?? 'Este telefone já está em uso por outro usuário.')
      : undefined);

  useEffect(() => {
    if (activeErrorSummary) {
      errorBannerRef.current?.focus();
    }
  }, [activeErrorSummary]);

  const handleFieldChange = <K extends FormField>(
    field: K,
    value: PerfilFormDraft[K],
  ) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
    setSuccessMessage(null);
    setFormErrorSummary(null);
    setFieldErrors((prev) => {
      if (!prev[field]) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (updateError) {
      resetUpdateError();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!perfil || !isDirty || isSaving) {
      return;
    }

    const errors = validarFormularioPerfil({ nome, telefone, curso, genero });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSuccessMessage(null);
      setFormErrorSummary(
        'Revise os campos destacados antes de salvar as alterações.',
      );
      return;
    }

    setFieldErrors({});
    setFormErrorSummary(null);
    setSuccessMessage(null);

    try {
      await atualizarPerfil(diffPayload);
      setDraft({});
      setSuccessMessage('Perfil atualizado com sucesso.');
    } catch {
      // Erro tratado e exposto pelo hook usePerfil em updateError / isConflictError
    }
  };

  const handleConfirmSair = async () => {
    if (isLoggingOut || isLoggingOff) {
      return;
    }
    setIsLoggingOut(true);
    try {
      await sair();
    } finally {
      setIsLoggingOut(false);
      setIsLogoutModalOpen(false);
    }
  };

  const handleConfirmLogoff = async () => {
    if (isLoggingOff) {
      return;
    }
    setIsLoggingOff(true);
    try {
      await encerrarTodasSessoes();
    } finally {
      setIsLoggingOff(false);
      setIsLogoffModalOpen(false);
    }
  };

  const isSessionActionPending = isLoggingOut || isLoggingOff;

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight text-brand-white">
          Meu Perfil
        </h1>
        <p className="text-sm sm:text-base text-slate-300">
          Visualize seus dados institucionais, atualize seu cadastro e gerencie
          suas sessões ativas.
        </p>
      </header>

      {isLoading && !perfil ? (
        <div
          role="status"
          className="bg-brand-white rounded-2xl shadow-lg border border-brand-gray-medium p-8 flex flex-col items-center justify-center gap-3 text-center"
        >
          <FiLoader
            aria-hidden="true"
            className="text-3xl text-brand-purple animate-spin motion-reduce:animate-none"
          />
          <p className="text-base font-medium text-slate-700">
            Carregando dados do perfil...
          </p>
        </div>
      ) : isError || !perfil ? (
        <div
          role="alert"
          className="bg-brand-white rounded-2xl shadow-lg border border-red-200 p-6 sm:p-8 space-y-4"
        >
          <div className="flex items-start gap-3">
            <FiAlertCircle
              aria-hidden="true"
              className="text-2xl text-red-600 shrink-0 mt-0.5"
            />
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-brand-black">
                Não foi possível carregar seu perfil
              </h2>
              <p className="text-sm text-slate-700">
                {queryError ??
                  'Ocorreu uma falha ao buscar seus dados cadastrais.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-brand-purple hover:bg-brand-purple-hover text-brand-white font-medium text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <FiRefreshCw
              aria-hidden="true"
              className={
                isFetching
                  ? 'animate-spin motion-reduce:animate-none'
                  : undefined
              }
            />
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          <section
            aria-labelledby="perfil-dados-titulo"
            className="bg-brand-white rounded-2xl shadow-lg border border-brand-gray-medium p-6 sm:p-8 space-y-6"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-brand-gray-light border border-brand-gray-medium text-brand-purple">
                <FiUser aria-hidden="true" className="text-xl" />
              </div>
              <div>
                <h2
                  id="perfil-dados-titulo"
                  className="text-xl font-semibold text-brand-black"
                >
                  Dados do Perfil
                </h2>
                <p className="text-sm text-slate-600">
                  Mantenha suas informações pessoais e acadêmicas atualizadas.
                </p>
              </div>
            </div>

            <div className="bg-brand-gray-light rounded-xl p-4 border border-brand-gray-medium space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Informações institucionais (somente leitura)
              </p>
              <dl className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <dt className="text-xs font-medium text-slate-600">E-mail</dt>
                  <dd className="mt-1 text-sm font-semibold text-brand-black break-all">
                    {perfil.email}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-600">
                    Matrícula
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-brand-black">
                    {perfil.matricula}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-slate-600">Cargo</dt>
                  <dd className="mt-1 text-sm font-semibold text-brand-black">
                    {CARGO_LABELS[perfil.cargo] ?? perfil.cargo}
                  </dd>
                </div>
              </dl>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {activeErrorSummary && (
                <div
                  ref={errorBannerRef}
                  role="alert"
                  tabIndex={-1}
                  className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                >
                  <FiAlertCircle
                    aria-hidden="true"
                    className="text-lg text-red-600 shrink-0 mt-0.5"
                  />
                  <span>{activeErrorSummary}</span>
                </div>
              )}

              {successMessage && (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm"
                >
                  <FiCheckCircle
                    aria-hidden="true"
                    className="text-lg text-emerald-700 shrink-0 mt-0.5"
                  />
                  <span>{successMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="perfil-nome"
                    className="block text-sm font-medium text-brand-black"
                  >
                    Nome completo
                  </label>
                  <input
                    id="perfil-nome"
                    name="nome"
                    type="text"
                    value={nome}
                    onChange={(event) =>
                      handleFieldChange('nome', event.target.value)
                    }
                    aria-invalid={Boolean(fieldErrors.nome)}
                    aria-describedby={
                      fieldErrors.nome ? 'perfil-nome-erro' : undefined
                    }
                    disabled={isSaving}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm text-brand-black bg-brand-white transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:outline-none disabled:bg-brand-gray-light disabled:cursor-not-allowed ${
                      fieldErrors.nome
                        ? 'border-red-500'
                        : 'border-brand-gray-medium'
                    }`}
                  />
                  {fieldErrors.nome && (
                    <p
                      id="perfil-nome-erro"
                      className="text-xs font-medium text-red-700"
                    >
                      {fieldErrors.nome}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="perfil-telefone"
                    className="block text-sm font-medium text-brand-black"
                  >
                    Telefone
                  </label>
                  <input
                    id="perfil-telefone"
                    name="telefone"
                    type="tel"
                    inputMode="numeric"
                    placeholder="(85) 99999-9999"
                    value={telefone}
                    onChange={(event) =>
                      handleFieldChange(
                        'telefone',
                        aplicarMascaraTelefone(event.target.value),
                      )
                    }
                    aria-invalid={Boolean(telefoneError)}
                    aria-describedby={
                      telefoneError ? 'perfil-telefone-erro' : undefined
                    }
                    disabled={isSaving}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm text-brand-black bg-brand-white transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:outline-none disabled:bg-brand-gray-light disabled:cursor-not-allowed ${
                      telefoneError
                        ? 'border-red-500'
                        : 'border-brand-gray-medium'
                    }`}
                  />
                  {telefoneError && (
                    <p
                      id="perfil-telefone-erro"
                      className="text-xs font-medium text-red-700"
                    >
                      {telefoneError}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="perfil-curso"
                    className="block text-sm font-medium text-brand-black"
                  >
                    Curso
                  </label>
                  <select
                    id="perfil-curso"
                    name="curso"
                    value={curso}
                    onChange={(event) =>
                      handleFieldChange('curso', event.target.value as Curso)
                    }
                    aria-invalid={Boolean(fieldErrors.curso)}
                    aria-describedby={
                      fieldErrors.curso ? 'perfil-curso-erro' : undefined
                    }
                    disabled={isSaving}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm text-brand-black bg-brand-white transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:outline-none disabled:bg-brand-gray-light disabled:cursor-not-allowed ${
                      fieldErrors.curso
                        ? 'border-red-500'
                        : 'border-brand-gray-medium'
                    }`}
                  >
                    {Object.values(Curso).map((cursoOption) => (
                      <option key={cursoOption} value={cursoOption}>
                        {formatarNomeCurso(cursoOption)}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.curso && (
                    <p
                      id="perfil-curso-erro"
                      className="text-xs font-medium text-red-700"
                    >
                      {fieldErrors.curso}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="perfil-genero"
                    className="block text-sm font-medium text-brand-black"
                  >
                    Gênero
                  </label>
                  <select
                    id="perfil-genero"
                    name="genero"
                    value={genero}
                    onChange={(event) =>
                      handleFieldChange('genero', event.target.value as Genero)
                    }
                    aria-invalid={Boolean(fieldErrors.genero)}
                    aria-describedby={
                      fieldErrors.genero ? 'perfil-genero-erro' : undefined
                    }
                    disabled={isSaving}
                    className={`w-full px-3.5 py-2.5 rounded-lg border text-sm text-brand-black bg-brand-white transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:outline-none disabled:bg-brand-gray-light disabled:cursor-not-allowed ${
                      fieldErrors.genero
                        ? 'border-red-500'
                        : 'border-brand-gray-medium'
                    }`}
                  >
                    {Object.values(Genero).map((generoOption) => (
                      <option key={generoOption} value={generoOption}>
                        {formatarGenero(generoOption)}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.genero && (
                    <p
                      id="perfil-genero-erro"
                      className="text-xs font-medium text-red-700"
                    >
                      {fieldErrors.genero}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={!isDirty || isSaving}
                  className="cursor-pointer inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-brand-purple hover:bg-brand-purple-hover text-brand-white font-medium text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving && (
                    <FiLoader
                      aria-hidden="true"
                      className="animate-spin motion-reduce:animate-none"
                    />
                  )}
                  {isSaving ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </section>

          <section
            aria-labelledby="perfil-sessoes-titulo"
            className="bg-brand-white rounded-2xl shadow-lg border border-brand-gray-medium p-6 sm:p-8 space-y-5"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-brand-gray-light border border-brand-gray-medium text-brand-purple">
                <FiShield aria-hidden="true" className="text-xl" />
              </div>
              <div className="space-y-1">
                <h2
                  id="perfil-sessoes-titulo"
                  className="text-xl font-semibold text-brand-black"
                >
                  Sessões e Segurança
                </h2>
                <p className="text-sm text-slate-600">
                  Use <strong>Sair</strong> para encerrar apenas a sessão deste
                  navegador. Use <strong>Encerrar todas as sessões</strong> para
                  revogar o acesso em todos os dispositivos conectados.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                ref={triggerLogoutRef}
                type="button"
                onClick={() => setIsLogoutModalOpen(true)}
                disabled={isSessionActionPending}
                className="cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-brand-gray-medium bg-brand-white hover:bg-brand-gray-light text-brand-black font-medium text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FiLogOut aria-hidden="true" />
                Sair
              </button>

              <button
                ref={triggerLogoffRef}
                type="button"
                onClick={() => setIsLogoffModalOpen(true)}
                disabled={isSessionActionPending}
                className="cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-red-300 bg-brand-white hover:bg-red-50 text-red-700 font-medium text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FiAlertTriangle aria-hidden="true" />
                Encerrar todas as sessões
              </button>
            </div>
          </section>
        </>
      )}

      <ModalConfirmarSaida
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={() => void handleConfirmSair()}
        isLoading={isLoggingOut}
        triggerRef={triggerLogoutRef}
      />

      <ModalConfirmacao
        isOpen={isLogoffModalOpen}
        onClose={() => setIsLogoffModalOpen(false)}
        onConfirm={() => void handleConfirmLogoff()}
        isLoading={isLoggingOff}
        triggerRef={triggerLogoffRef}
        variant="danger"
        titulo="Encerrar todas as sessões?"
        descricao="Todas as sessões ativas em outros navegadores e dispositivos serão desconectadas imediatamente, exigindo novo login."
        confirmLabel="Confirmar encerramento"
        loadingLabel="Encerrando..."
      />
    </div>
  );
}
