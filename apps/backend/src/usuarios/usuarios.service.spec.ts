import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { Cargo, Curso, Genero, type UsuarioResumo } from '@lauf/shared';
import { Prisma } from '@prisma/client';
import { UsuariosService } from './usuarios.service';
import { PrismaService } from '../prisma/prisma.service';
import { AtualizarPerfilDto } from './dto/atualizar-perfil.dto';

const mockPrismaService = {
  usuario: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

const EXPECTED_SELECT = {
  id: true,
  nome: true,
  email: true,
  matricula: true,
  telefone: true,
  cargo: true,
  curso: true,
  genero: true,
};

const createUsuarioBanco = (
  overrides: Partial<UsuarioResumo> = {},
): UsuarioResumo => ({
  id: 'usr-123',
  nome: 'Maria Silva',
  email: 'maria@lauf.com',
  matricula: '20240001',
  telefone: '85989694059',
  cargo: Cargo.ALUNO,
  curso: Curso.ENGENHARIA_DA_COMPUTACAO,
  genero: Genero.FEMININO,
  ...overrides,
});

describe('UsuariosService', () => {
  let service: UsuariosService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsuariosService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<UsuariosService>(UsuariosService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('buscarPerfil', () => {
    it('deve retornar UsuarioResumo via select explícito sem campos sensíveis', async () => {
      const usuarioBanco = createUsuarioBanco();
      mockPrismaService.usuario.findUnique.mockResolvedValue(usuarioBanco);

      const resultado = await service.buscarPerfil('usr-123');

      expect(mockPrismaService.usuario.findUnique).toHaveBeenCalledWith({
        where: { id: 'usr-123' },
        select: EXPECTED_SELECT,
      });
      const selectArg =
        mockPrismaService.usuario.findUnique.mock.calls[0][0].select;
      expect(selectArg).not.toHaveProperty('senha');
      expect(selectArg).not.toHaveProperty('tokenRecuperacaoSenha');
      expect(selectArg).not.toHaveProperty('tokenRecuperacaoExpiraEm');
      expect(resultado).toEqual(usuarioBanco);
      expect(resultado).not.toHaveProperty('senha');
      expect(resultado).not.toHaveProperty('tokenRecuperacaoSenha');
      expect(resultado).not.toHaveProperty('tokenRecuperacaoExpiraEm');
    });

    it('deve lançar NotFoundException (404) quando o usuário não existir', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(null);

      await expect(service.buscarPerfil('usr-inexistente')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('atualizarPerfil', () => {
    it('deve atualizar parcialmente apenas nome com trim e retornar UsuarioResumo', async () => {
      const usuarioAtualizado = createUsuarioBanco({ nome: 'Maria Oliveira' });
      mockPrismaService.usuario.update.mockResolvedValue(usuarioAtualizado);

      const dto: AtualizarPerfilDto = { nome: '  Maria Oliveira  ' };
      const resultado = await service.atualizarPerfil('usr-123', dto);

      expect(mockPrismaService.usuario.update).toHaveBeenCalledWith({
        where: { id: 'usr-123' },
        data: { nome: 'Maria Oliveira' },
        select: EXPECTED_SELECT,
      });
      expect(resultado).toEqual(usuarioAtualizado);
    });

    it('deve atualizar parcialmente telefone e curso e retornar UsuarioResumo', async () => {
      const usuarioAtualizado = createUsuarioBanco({
        telefone: '85999887766',
        curso: Curso.CIENCIAS_AERONAUTICAS,
      });
      mockPrismaService.usuario.update.mockResolvedValue(usuarioAtualizado);

      const dto: AtualizarPerfilDto = {
        telefone: '85999887766',
        curso: Curso.CIENCIAS_AERONAUTICAS,
      };
      const resultado = await service.atualizarPerfil('usr-123', dto);

      expect(mockPrismaService.usuario.update).toHaveBeenCalledWith({
        where: { id: 'usr-123' },
        data: {
          telefone: '85999887766',
          curso: Curso.CIENCIAS_AERONAUTICAS,
        },
        select: EXPECTED_SELECT,
      });
      expect(resultado).toEqual(usuarioAtualizado);
    });

    it('deve atualizar todos os 4 campos permitidos retornando UsuarioResumo sem campos sensíveis', async () => {
      const usuarioAtualizado = createUsuarioBanco({
        nome: 'João Pedro',
        telefone: '85988776655',
        curso: Curso.SEGURANCA_DA_INFORMACAO,
        genero: Genero.MASCULINO,
      });
      mockPrismaService.usuario.update.mockResolvedValue(usuarioAtualizado);

      const dto: AtualizarPerfilDto = {
        nome: 'João Pedro',
        telefone: '85988776655',
        curso: Curso.SEGURANCA_DA_INFORMACAO,
        genero: Genero.MASCULINO,
      };
      const resultado = await service.atualizarPerfil('usr-123', dto);

      expect(mockPrismaService.usuario.update).toHaveBeenCalledWith({
        where: { id: 'usr-123' },
        data: {
          nome: 'João Pedro',
          telefone: '85988776655',
          curso: Curso.SEGURANCA_DA_INFORMACAO,
          genero: Genero.MASCULINO,
        },
        select: EXPECTED_SELECT,
      });
      expect(resultado).toEqual(usuarioAtualizado);
      expect(resultado).not.toHaveProperty('senha');
      expect(resultado).not.toHaveProperty('tokenRecuperacaoSenha');
    });

    it('deve ignorar campos protegidos (cargo, matricula, email, id, senha) injetados em runtime', async () => {
      const usuarioAtualizado = createUsuarioBanco({ nome: 'Maria Editada' });
      mockPrismaService.usuario.update.mockResolvedValue(usuarioAtualizado);

      const dtoMalicioso = {
        nome: 'Maria Editada',
        cargo: Cargo.COORDENADOR,
        matricula: '99999999',
        email: 'admin@lauf.com',
        id: 'outro-id',
        senha: 'hacked-password',
      } as unknown as AtualizarPerfilDto;

      await service.atualizarPerfil('usr-123', dtoMalicioso);

      expect(mockPrismaService.usuario.update).toHaveBeenCalledTimes(1);
      const updateCall = mockPrismaService.usuario.update.mock.calls[0][0];
      expect(updateCall.where).toEqual({ id: 'usr-123' });
      expect(updateCall.data).toEqual({ nome: 'Maria Editada' });
      expect(updateCall.data).not.toHaveProperty('cargo');
      expect(updateCall.data).not.toHaveProperty('matricula');
      expect(updateCall.data).not.toHaveProperty('email');
      expect(updateCall.data).not.toHaveProperty('id');
      expect(updateCall.data).not.toHaveProperty('senha');
    });

    it('deve chamar buscarPerfil sem executar update quando dto estiver vazio ou apenas com null/undefined', async () => {
      const usuarioBanco = createUsuarioBanco();
      mockPrismaService.usuario.findUnique.mockResolvedValue(usuarioBanco);

      const resultadoVazio = await service.atualizarPerfil('usr-123', {});
      expect(resultadoVazio).toEqual(usuarioBanco);

      const dtoComNulos = {
        nome: undefined,
        telefone: null,
      } as unknown as AtualizarPerfilDto;
      const resultadoNulo = await service.atualizarPerfil(
        'usr-123',
        dtoComNulos,
      );
      expect(resultadoNulo).toEqual(usuarioBanco);

      expect(mockPrismaService.usuario.update).not.toHaveBeenCalled();
      expect(mockPrismaService.usuario.findUnique).toHaveBeenCalledTimes(2);
    });

    it('deve lançar NotFoundException (404) quando dto estiver vazio e usuário não existir', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(null);

      await expect(
        service.atualizarPerfil('usr-inexistente', {}),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrismaService.usuario.update).not.toHaveBeenCalled();
    });

    it('deve lançar ConflictException (409) para PrismaClientKnownRequestError P2002 sem expor PII em logs', async () => {
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`telefone`)',
        {
          code: 'P2002',
          clientVersion: '7.8.0',
        },
      );
      mockPrismaService.usuario.update.mockRejectedValue(prismaError);

      await expect(
        service.atualizarPerfil('usr-123', {
          nome: 'Maria Secreta',
          telefone: '85989694059',
        }),
      ).rejects.toThrow(ConflictException);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const loggedMessage = warnSpy.mock.calls[0].join(' ');
      expect(loggedMessage).toContain('usr-123');
      expect(loggedMessage).not.toContain('85989694059');
      expect(loggedMessage).not.toContain('Maria Secreta');
    });

    it('deve lançar ConflictException (409) quando erro possuir código P2002 em objeto simples', async () => {
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      mockPrismaService.usuario.update.mockRejectedValue({ code: 'P2002' });

      await expect(
        service.atualizarPerfil('usr-123', { telefone: '85989694059' }),
      ).rejects.toThrow(ConflictException);

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy.mock.calls[0].join(' ')).not.toContain('85989694059');
    });

    it('deve lançar NotFoundException (404) quando Prisma rejeitar com P2025', async () => {
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Record to update not found.',
        {
          code: 'P2025',
          clientVersion: '7.8.0',
        },
      );
      mockPrismaService.usuario.update.mockRejectedValue(prismaError);

      await expect(
        service.atualizarPerfil('usr-inexistente', { nome: 'Maria' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve repropagar erros inesperados sem expor PII nos logs', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      mockPrismaService.usuario.update.mockRejectedValue(
        new Error('db connection error'),
      );

      await expect(
        service.atualizarPerfil('usr-123', {
          nome: 'Maria Secreta',
          telefone: '85989694059',
        }),
      ).rejects.toThrow('db connection error');

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const loggedMessage = errorSpy.mock.calls[0].join(' ');
      expect(loggedMessage).toContain('usr-123');
      expect(loggedMessage).not.toContain('85989694059');
      expect(loggedMessage).not.toContain('Maria Secreta');
    });
  });
});
