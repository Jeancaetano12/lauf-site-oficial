import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Cargo, Curso, Genero, type UsuarioResumo } from '@lauf/shared';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AtualizarPerfilDto } from './dto/atualizar-perfil.dto';

const mockUsuariosService = {
  buscarPerfil: jest.fn(),
  atualizarPerfil: jest.fn(),
};

const createUsuarioResumo = (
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

describe('UsuariosController', () => {
  let controller: UsuariosController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsuariosController],
      providers: [
        {
          provide: UsuariosService,
          useValue: mockUsuariosService,
        },
      ],
    }).compile();

    controller = module.get<UsuariosController>(UsuariosController);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('deve estar definido', () => {
    expect(controller).toBeDefined();
  });

  it('deve proteger buscarPerfil e atualizarPerfil com JwtAuthGuard', () => {
    const guardsBuscar = Reflect.getMetadata(
      GUARDS_METADATA,
      UsuariosController.prototype.buscarPerfil,
    ) as unknown[];
    const guardsAtualizar = Reflect.getMetadata(
      GUARDS_METADATA,
      UsuariosController.prototype.atualizarPerfil,
    ) as unknown[];

    expect(guardsBuscar).toContain(JwtAuthGuard);
    expect(guardsAtualizar).toContain(JwtAuthGuard);
  });

  describe('buscarPerfil (GET /usuarios/me)', () => {
    it('deve delegar para usuariosService.buscarPerfil com user.id e retornar UsuarioResumo', async () => {
      const logSpy = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      const resumo = createUsuarioResumo();
      mockUsuariosService.buscarPerfil.mockResolvedValue(resumo);

      const resultado = await controller.buscarPerfil({ id: 'usr-123' });

      expect(mockUsuariosService.buscarPerfil).toHaveBeenCalledWith('usr-123');
      expect(resultado).toEqual(resumo);
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy.mock.calls[0].join(' ')).toContain('usr-123');
      expect(logSpy.mock.calls[0].join(' ')).not.toContain('maria@lauf.com');
    });

    it('deve propagar NotFoundException quando o usuário não existir', async () => {
      mockUsuariosService.buscarPerfil.mockRejectedValue(
        new NotFoundException('Usuário não encontrado.'),
      );

      await expect(
        controller.buscarPerfil({ id: 'usr-inexistente' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('atualizarPerfil (PATCH /usuarios/me)', () => {
    it('deve delegar para usuariosService.atualizarPerfil com user.id e dto e logar apenas nomes dos campos', async () => {
      const logSpy = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      const dto: AtualizarPerfilDto = {
        nome: 'Maria Editada',
        telefone: '85999887766',
      };
      const resumoAtualizado = createUsuarioResumo(dto);
      mockUsuariosService.atualizarPerfil.mockResolvedValue(resumoAtualizado);

      const resultado = await controller.atualizarPerfil(
        { id: 'usr-123' },
        dto,
      );

      expect(mockUsuariosService.atualizarPerfil).toHaveBeenCalledWith(
        'usr-123',
        dto,
      );
      expect(resultado).toEqual(resumoAtualizado);
      expect(logSpy).toHaveBeenCalledTimes(1);
      const logMsg = logSpy.mock.calls[0].join(' ');
      expect(logMsg).toContain('usr-123');
      expect(logMsg).toContain('nome');
      expect(logMsg).toContain('telefone');
      expect(logMsg).not.toContain('Maria Editada');
      expect(logMsg).not.toContain('85999887766');
    });

    it('deve propagar ConflictException e NotFoundException sem engolir exceções', async () => {
      mockUsuariosService.atualizarPerfil.mockRejectedValueOnce(
        new ConflictException(
          'Este telefone já está em uso por outro usuário.',
        ),
      );
      await expect(
        controller.atualizarPerfil(
          { id: 'usr-123' },
          { telefone: '85989694059' },
        ),
      ).rejects.toThrow(ConflictException);

      mockUsuariosService.atualizarPerfil.mockRejectedValueOnce(
        new NotFoundException('Usuário não encontrado.'),
      );
      await expect(
        controller.atualizarPerfil({ id: 'usr-123' }, { nome: 'Maria' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('AtualizarPerfilDto & ValidationPipe', () => {
    const validationPipe = new ValidationPipe({ whitelist: true });

    it('deve aceitar payload vazio {}', async () => {
      const dto = plainToInstance(AtualizarPerfilDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);

      const transformed = await validationPipe.transform(
        {},
        { type: 'body', metatype: AtualizarPerfilDto },
      );
      expect(transformed).toEqual({});
    });

    it('deve aceitar atualização parcial e completa com valores válidos e enums de @lauf/shared', async () => {
      const parcial = plainToInstance(AtualizarPerfilDto, {
        nome: '  Érica Ávila dos Santos  ',
      });
      expect(await validate(parcial)).toHaveLength(0);

      const completo = plainToInstance(AtualizarPerfilDto, {
        nome: 'João Silva',
        telefone: '85989694059',
        curso: Curso.ENGENHARIA_DA_COMPUTACAO,
        genero: Genero.OUTRO,
      });
      expect(await validate(completo)).toHaveLength(0);
    });

    it('deve rejeitar null explícito em qualquer campo opcional', async () => {
      for (const payload of [
        { nome: null },
        { telefone: null },
        { curso: null },
        { genero: null },
      ]) {
        const dto = plainToInstance(AtualizarPerfilDto, payload);
        const errors = await validate(dto);
        expect(errors.length).toBeGreaterThan(0);

        await expect(
          validationPipe.transform(payload, {
            type: 'body',
            metatype: AtualizarPerfilDto,
          }),
        ).rejects.toThrow(BadRequestException);
      }
    });

    it('deve rejeitar nomes inválidos (letras repetidas, números, símbolos ou vazio)', async () => {
      for (const nomeInvalido of ['aaaaaa', 'João 123', 'João @ Silva', '']) {
        const dto = plainToInstance(AtualizarPerfilDto, {
          nome: nomeInvalido,
        });
        const errors = await validate(dto);
        expect(errors.find((e) => e.property === 'nome')).toBeDefined();
      }
    });

    it('deve rejeitar telefones inválidos (comprimento incorreto, DDD 00, sem nono dígito ou dígitos repetidos)', async () => {
      for (const telefoneInvalido of [
        '8598969405',
        '859896940591',
        '00989694059',
        '85889694059',
        '99999999999',
        '11111111111',
        '',
      ]) {
        const dto = plainToInstance(AtualizarPerfilDto, {
          telefone: telefoneInvalido,
        });
        const errors = await validate(dto);
        expect(errors.find((e) => e.property === 'telefone')).toBeDefined();
      }
    });

    it('deve rejeitar valores de curso e genero fora dos enums de @lauf/shared', async () => {
      const dtoCursoInvalido = plainToInstance(AtualizarPerfilDto, {
        curso: 'CURSO_INEXISTENTE',
      });
      const errosCurso = await validate(dtoCursoInvalido);
      expect(errosCurso.find((e) => e.property === 'curso')).toBeDefined();

      const dtoGeneroInvalido = plainToInstance(AtualizarPerfilDto, {
        genero: 'GENERO_INEXISTENTE',
      });
      const errosGenero = await validate(dtoGeneroInvalido);
      expect(errosGenero.find((e) => e.property === 'genero')).toBeDefined();
    });

    it('deve remover propriedades não declaradas via ValidationPipe({ whitelist: true })', async () => {
      const payload = {
        nome: 'Maria Silva',
        telefone: '85989694059',
        cargo: Cargo.COORDENADOR,
        matricula: '99999999',
        email: 'admin@lauf.com',
        id: 'id-forjado',
        senha: 'nova-senha-forjada',
      };

      const resultado = await validationPipe.transform(payload, {
        type: 'body',
        metatype: AtualizarPerfilDto,
      });

      expect(resultado).toEqual({
        nome: 'Maria Silva',
        telefone: '85989694059',
      });
      expect(resultado).not.toHaveProperty('cargo');
      expect(resultado).not.toHaveProperty('matricula');
      expect(resultado).not.toHaveProperty('email');
      expect(resultado).not.toHaveProperty('id');
      expect(resultado).not.toHaveProperty('senha');
    });
  });
});
