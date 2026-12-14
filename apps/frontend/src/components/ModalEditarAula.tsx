import { type FormEvent, useState } from 'react';
import { AiOutlineSchedule } from 'react-icons/ai';
import { useAuth } from '../context/AuthContext';
import { useAulas, type Aula, type UpdateAulaDTO } from '../hooks/useAulas';

interface ModalEditarAulaProps {
    isOpen: boolean;
    onClose: () => void;
    aula: Aula;
    onAulaUpdated?: () => void;
}

interface ModalEditarAulaContentProps {
    onClose: () => void;
    aula: Aula;
    onAulaUpdated?: () => void;
}

function formatDateInput(date: Date): string {
    const ano = date.getFullYear();
    const mes = String(date.getMonth() + 1).padStart(2, '0');
    const dia = String(date.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function formatTimeInput(date: Date): string {
    const horas = String(date.getHours()).padStart(2, '0');
    const minutos = String(date.getMinutes()).padStart(2, '0');
    return `${horas}:${minutos}`;
}

function ModalEditarAulaContent({ onClose, aula, onAulaUpdated }: ModalEditarAulaContentProps) {
    const { user } = useAuth();
    const isCoordenador = user?.cargo === 'COORDENADOR';
    const isProfessor = user?.cargo === 'PROFESSOR';

    const { updateAula, isUpdating, error, professores } = useAulas({
        enableProfessores: isCoordenador,
    });

    const [titulo, setTitulo] = useState(aula.titulo || '');
    const [local, setLocal] = useState(aula.local || '');
    const [descricao, setDescricao] = useState(aula.descricao || '');
    const [data, setData] = useState(() => formatDateInput(new Date(aula.dataHora)));
    const [hora, setHora] = useState(() => formatTimeInput(new Date(aula.dataHora)));
    const [professorId, setProfessorId] = useState(
        () => aula.professor.id || (isProfessor ? (user?.id ?? '') : ''),
    );

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();

        if (!titulo.trim() || !local.trim()) {
            return; // Bloqueia submissão se forem apenas espaços vazios
        }

        // Montar a string ISO "YYYY-MM-DDTHH:mm:00" e então new Date()
        // O Date assume o timezone local, e o toISOString converte para UTC
        // compatível com o Prisma e o DTO
        const dateString = `${data}T${hora}:00`;
        const dateObj = new Date(dateString);

        const dto: UpdateAulaDTO = {
            id: aula.id,
            titulo,
            local,
            descricao,
            dataHora: dateObj.toISOString(),
            status: 'AGENDADA',
            professorId,
        };

        try {
            await updateAula(aula.id, dto);
            onAulaUpdated?.();
            onClose();
        } catch {
            // Erro já tratado no hook, apenas evita o fechamento
        }
    };

    return (
        <div className="cal-modal-overlay flex items-center justify-center z-50 fixed inset-0 bg-black bg-opacity-50" onClick={onClose}>
            <div className="cal-modal w-full max-w-md bg-white rounded-xl shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-xl font-bold text-gray-800">Editar Aula</h3>
                    <button onClick={onClose} aria-label="Fechar" className="cursor-pointer text-gray-500 hover:text-gray-800 text-2xl font-bold">&times;</button>
                </div>

                {error && (
                    <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-md border border-red-200 text-sm">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div>
                        <label htmlFor="editar-titulo" className="block text-sm font-medium text-black mb-1">
                            Título da Aula <span className="text-xs text-gray-500">{titulo.length}/30</span>
                        </label>
                        <input
                            id="editar-titulo"
                            type="text"
                            value={titulo}
                            onChange={(e) => setTitulo(e.target.value)}
                            className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            placeholder="Ex: Treinamento Funcional"
                            maxLength={30}
                            required
                        />
                    </div>

                    <div>
                        <label htmlFor="editar-local" className="block text-sm font-medium text-black mb-1">
                            Local <span className="text-xs text-gray-500">{local.length}/50</span>
                        </label>
                        <input
                            id="editar-local"
                            type="text"
                            value={local}
                            onChange={(e) => setLocal(e.target.value)}
                            className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            placeholder="Ex: Sala 1"
                            maxLength={50}
                            required
                        />
                    </div>

                    <div>
                        <label htmlFor="editar-descricao" className="block text-sm font-medium text-black mb-1">
                            Descrição <span className="text-xs text-gray-500">{descricao.length}/140</span>
                        </label>
                        <textarea
                            id="editar-descricao"
                            value={descricao}
                            onChange={(e) => setDescricao(e.target.value)}
                            className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            placeholder="Ex: Treinamento Funcional"
                            maxLength={140}
                        />
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label htmlFor="editar-data" className="block text-sm font-medium text-black mb-1">Data</label>
                            <input
                                id="editar-data"
                                type="date"
                                value={data}
                                onChange={(e) => setData(e.target.value)}
                                className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                                required
                            />
                        </div>
                        <div className="flex-1">
                            <label htmlFor="editar-hora" className="block text-sm font-medium text-black mb-1">Horário</label>
                            <input
                                id="editar-hora"
                                type="time"
                                value={hora}
                                onChange={(e) => setHora(e.target.value)}
                                className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                                required
                            />
                        </div>
                    </div>

                    {isCoordenador && (
                        <div>
                            <label htmlFor="editar-professor" className="block text-sm font-medium text-black mb-1">Professor</label>
                            <select
                                id="editar-professor"
                                value={professorId}
                                onChange={(e) => setProfessorId(e.target.value)}
                                className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none bg-white"
                            >
                                <option value="" disabled>Selecione um professor</option>
                                {professores.map((prof) => (
                                    <option key={prof.id} value={prof.id}>{prof.nome}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="mt-4 flex justify-end gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="cursor-pointer px-4 py-2 border border-gray-300 text-black rounded-md hover:bg-red-300 transition-colors font-medium"
                            disabled={isUpdating}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isUpdating}
                            className="cursor-pointer px-4 py-2 bg-brand-purple text-brand-white rounded-md hover:bg-brand-purple-hover transition-colors disabled:opacity-70 disabled:cursor-wait font-medium flex items-center justify-center min-w-30"
                        >
                            {isUpdating ? <AiOutlineSchedule className="mr-2 animate-spin" /> : <AiOutlineSchedule className="mr-2" />}
                            Atualizar
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default function ModalEditarAula({ isOpen, onClose, aula, onAulaUpdated }: ModalEditarAulaProps) {
    if (!isOpen) return null;

    return (
        <ModalEditarAulaContent
            key={`${aula.id}-${aula.dataHora}-${aula.titulo}-${aula.local}-${aula.professor.id}`}
            onClose={onClose}
            aula={aula}
            onAulaUpdated={onAulaUpdated}
        />
    );
}
