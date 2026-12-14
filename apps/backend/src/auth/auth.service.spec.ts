import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Curso } from '@prisma/client';
import { MailService } from '../mail/mail.service';

jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn(),
}));

const mockPrismaService = {
  solicitacaoInscricao: {
    findFirst: jest.fn(),
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  usuario: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  sessao: {
    deleteMany: jest.fn(),
    delete: jest.fn(),
    create: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
  },
};

const mockJwtService = {
  sign: jest.fn(),
};

const mockMailService = {
  enviarEmailConfirmacaoSolicitacao: jest.fn(),
  enviarEmailAprovacao: jest.fn(),
  enviarEmailRecuperacaoSenha: jest.fn(),
  enviarEmailRecuperacaoSenhaSucesso: jest.fn(),
  enviarEmailRejeicao: jest.fn(),
  enviarEmailLogin: jest.fn(),
};

const createMockUsuario = (overrides: Record<string, unknown> = {}) => ({
  id: 'user-id',
  matricula: '25047381',
  senha: 'hash',
  cargo: 'ALUNO',
  email: 'aluno@lauf.com',
  nome: 'João',
  telefone: '85989694059',
  curso: Curso.ENGENHARIA_DA_COMPUTACAO,
  ...overrides,
});

describe('AuthService', () => {
  let service: AuthService;
  let loggerSpies: jest.SpyInstance[];

  const expectTokensNotLogged = (tokens: string[]) => {
    const loggedMessages = loggerSpies.flatMap((spy) =>
      spy.mock.calls.map((args) => args.map(String).join(' ')),
    );

    for (const token of tokens) {
      for (const message of loggedMessages) {
        expect(message).not.toContain(token);
      }
    }
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    mockJwtService.sign.mockReturnValue('meu-token-jwt-falso');
    mockMailService.enviarEmailConfirmacaoSolicitacao.mockResolvedValue({});
    mockMailService.enviarEmailAprovacao.mockResolvedValue({});
    mockMailService.enviarEmailRecuperacaoSenha.mockResolvedValue({});
    mockMailService.enviarEmailRecuperacaoSenhaSucesso.mockResolvedValue({});
    mockMailService.enviarEmailRejeicao.mockResolvedValue({});
    mockMailService.enviarEmailLogin.mockResolvedValue({});

    loggerSpies = [
      jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined),
    ];

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: MailService, useValue: mockMailService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('concluirCadastro', () => {
    it('deve criar o usuario, hashear a senha e limpar a solicitacao', async () => {
      const dataFutura = new Date();
      dataFutura.setDate(dataFutura.getDate() + 1);
      const tokenRegistro = 'token-registro-valido-123';

      mockPrismaService.solicitacaoInscricao.findUnique.mockResolvedValue({
        id: 'sol_1234567890abcdef',
        tokenRegistro,
        tokenRegistroExpiraEm: dataFutura,
        nome: 'João',
        email: 'joao@t.com',
        matricula: '01548379',
        telefone: '85989694059',
        genero: 'MASCULINO',
        curso: Curso.ENGENHARIA_DA_COMPUTACAO,
        cargoPretendido: 'ALUNO',
      });

      (bcrypt.hash as jest.Mock).mockResolvedValue('minhasenha_hasheada');
      mockPrismaService.usuario.create.mockResolvedValue(
        createMockUsuario({
          id: 'user-id',
          senha: 'minhasenha_hasheada',
        }),
      );
      mockPrismaService.solicitacaoInscricao.update.mockResolvedValue({
        status: 'APROVADA',
      });

      const resultado = await service.concluirCadastro({
        tokenRegistro,
        senha: '01548379',
      });

      expect(mockPrismaService.usuario.create).toHaveBeenCalled();
      expect(mockPrismaService.solicitacaoInscricao.update).toHaveBeenCalled();
      expect((resultado.usuario as any).senha).toBeUndefined();
      expect(resultado.message).toBe('Cadastro concluído com sucesso.');
      expectTokensNotLogged([tokenRegistro]);
    });

    it('deve rejeitar se o token ja tiver expirado sem expor o token nos logs', async () => {
      const dataPassada = new Date();
      dataPassada.setDate(dataPassada.getDate() - 1);
      const tokenRegistro = 'token-registro-expirado-123';

      mockPrismaService.solicitacaoInscricao.findUnique.mockResolvedValue({
        id: 'sol_1234567890abcdef',
        tokenRegistro,
        tokenRegistroExpiraEm: dataPassada,
        nome: 'João',
        email: 'joao@t.com',
        matricula: '01548379',
        telefone: '85989694059',
        genero: 'MASCULINO',
        curso: Curso.ENGENHARIA_DA_COMPUTACAO,
        cargoPretendido: 'ALUNO',
      });

      await expect(
        service.concluirCadastro({
          tokenRegistro,
          senha: '01548379',
        }),
      ).rejects.toThrow(BadRequestException);

      expectTokensNotLogged([tokenRegistro]);
    });

    it('deve rejeitar se o token nao existir sem expor o token nos logs', async () => {
      const tokenRegistro = 'token-registro-inexistente-123';
      mockPrismaService.solicitacaoInscricao.findUnique.mockResolvedValue(null);

      await expect(
        service.concluirCadastro({
          tokenRegistro,
          senha: '01548379',
        }),
      ).rejects.toThrow(NotFoundException);

      expectTokensNotLogged([tokenRegistro]);
    });
  });

  describe('login', () => {
    const mockUsuarioLogin = (cargo: string, matricula: string) => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          id: `user-${cargo.toLowerCase()}`,
          matricula,
          cargo,
          email: `${cargo.toLowerCase()}@lauf.com`,
          nome: `Usuário ${cargo}`,
          telefone: '85999990000',
        }),
      );
      mockPrismaService.sessao.create.mockResolvedValue({});
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    };

    it('deve rejeitar aluno com matrícula de 9 dígitos antes de comparar a senha', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          matricula: '250473810',
          cargo: 'ALUNO',
        }),
      );

      await expect(
        service.login({ matricula: '250473810', senha: 'senha123' }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockPrismaService.usuario.findUnique).toHaveBeenCalledWith({
        where: { matricula: '250473810' },
      });
      expect(bcrypt.compare).not.toHaveBeenCalled();
    });

    it('deve retornar accessToken e refreshToken para credenciais validas sem expor refreshToken nos logs', async () => {
      mockUsuarioLogin('ALUNO', '25047381');

      const resultado = await service.login({
        matricula: '25047381',
        senha: 'senha123',
      });

      expect(resultado.accessToken).toBe('meu-token-jwt-falso');
      expect(resultado.refreshToken).toBeDefined();
      expectTokensNotLogged([resultado.accessToken, resultado.refreshToken]);
    });

    it.each([
      ['ALUNO', '25047381'],
      ['PROFESSOR', '240694182'],
      ['COORDENADOR', '240581739'],
    ])(
      'deve autenticar %s com a matrícula de comprimento esperado',
      async (cargo, matricula) => {
        mockUsuarioLogin(cargo, matricula);

        const resultado = await service.login({ matricula, senha: 'senha123' });

        expect(bcrypt.compare).toHaveBeenCalledWith('senha123', 'hash');
        expect(resultado.accessToken).toBe('meu-token-jwt-falso');
      },
    );

    it.each([
      ['ALUNO', '250473810'],
      ['PROFESSOR', '24069418'],
      ['COORDENADOR', '24058173'],
    ])(
      'deve rejeitar %s com matrícula de comprimento incompatível antes do bcrypt',
      async (cargo, matricula) => {
        mockUsuarioLogin(cargo, matricula);

        await expect(
          service.login({ matricula, senha: 'senha123' }),
        ).rejects.toThrow('Credenciais inválidas.');

        expect(mockPrismaService.usuario.findUnique).toHaveBeenCalledWith({
          where: { matricula },
        });
        expect(bcrypt.compare).not.toHaveBeenCalled();
      },
    );

    it.each(['25047381', '240581739'])(
      'deve preservar a aceitação de MONITOR para matrícula de %s',
      async (matricula) => {
        mockUsuarioLogin('MONITOR', matricula);

        const resultado = await service.login({ matricula, senha: 'senha123' });

        expect(bcrypt.compare).toHaveBeenCalledWith('senha123', 'hash');
        expect(resultado.accessToken).toBe('meu-token-jwt-falso');
      },
    );

    it('deve lançar erro se a senha estiver errada', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          matricula: '01548379',
          cargo: 'ALUNO',
        }),
      );
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.login({ matricula: '01548379', senha: '123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve lançar um erro caso não existir usuario', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ matricula: '01548379', senha: '01548379' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('solicitarRecuperacaoSenha', () => {
    it('deve gerar o token de recuperacao e retornar mensagem de sucesso quando usuario existir', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          email: 'joao@teste.com',
          matricula: '01548379',
        }),
      );
      mockPrismaService.usuario.update.mockResolvedValue({});

      const resultado = await service.solicitarRecuperacaoSenha({
        email: 'joao@teste.com',
        matricula: '01548379',
      });

      expect(mockPrismaService.usuario.findUnique).toHaveBeenCalledWith({
        where: { email: 'joao@teste.com', matricula: '01548379' },
      });
      expect(mockPrismaService.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-id' },
          data: expect.objectContaining({
            tokenRecuperacaoSenha: expect.any(String),
            tokenRecuperacaoExpiraEm: expect.any(Date),
          }),
        }),
      );
      expect(mockMailService.enviarEmailRecuperacaoSenha).toHaveBeenCalled();
      const tokenGerado: string =
        mockPrismaService.usuario.update.mock.calls[0][0].data
          .tokenRecuperacaoSenha;
      expect(resultado.message).toBe(
        'Se o e-mail existir, um link de recuperação foi enviado.',
      );
      expect(resultado).not.toHaveProperty('tokenGerado');
      expectTokensNotLogged([tokenGerado]);
    });

    it('deve ter o token de recuperação removido caso falha no envio do email', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          email: 'joao@teste.com',
          matricula: '01548379',
        }),
      );
      mockPrismaService.usuario.update.mockResolvedValue({});
      mockMailService.enviarEmailRecuperacaoSenha.mockResolvedValueOnce(0);

      await expect(
        service.solicitarRecuperacaoSenha({
          email: 'joao@teste.com',
          matricula: '01548379',
        }),
      ).rejects.toThrow(InternalServerErrorException);

      expect(mockPrismaService.usuario.findUnique).toHaveBeenCalledWith({
        where: { email: 'joao@teste.com', matricula: '01548379' },
      });
      expect(mockPrismaService.usuario.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: { id: 'user-id' },
          data: expect.objectContaining({
            tokenRecuperacaoSenha: null,
            tokenRecuperacaoExpiraEm: null,
          }),
        }),
      );
    });

    it('deve retornar mensagem de sucesso mesmo quando usuario nao existir (seguranca)', async () => {
      mockPrismaService.usuario.findUnique.mockResolvedValue(null);

      const resultado = await service.solicitarRecuperacaoSenha({
        email: 'naoexiste@teste.com',
        matricula: '00000000',
      });

      expect(mockPrismaService.usuario.findUnique).toHaveBeenCalled();
      expect(resultado.message).toBe(
        'Se o e-mail existir, um link de recuperação foi enviado.',
      );
      expect(resultado).not.toHaveProperty('tokenGerado');
    });

    it('deve gerar um token com expiracao de 1 hora', async () => {
      const agora = new Date();

      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          email: 'joao@teste.com',
          matricula: '01548379',
        }),
      );
      mockPrismaService.usuario.update.mockResolvedValue({});

      await service.solicitarRecuperacaoSenha({
        email: 'joao@teste.com',
        matricula: '01548379',
      });

      const chamada = mockPrismaService.usuario.update.mock.calls[0][0];
      const expiracao: Date = chamada.data.tokenRecuperacaoExpiraEm;

      const diferencaMs = expiracao.getTime() - agora.getTime();
      expect(diferencaMs).toBeGreaterThan(59 * 60 * 1000);
      expect(diferencaMs).toBeLessThanOrEqual(61 * 60 * 1000);
    });
  });

  describe('redefinirSenha', () => {
    it('deve redefinir a senha, revogar sessoes e limpar o token com sucesso', async () => {
      const dataFutura = new Date();
      dataFutura.setHours(dataFutura.getHours() + 1);
      const tokenRecuperacao = 'token-recuperacao-valido-123';

      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          tokenRecuperacaoSenha: tokenRecuperacao,
          tokenRecuperacaoExpiraEm: dataFutura,
        }),
      );
      mockPrismaService.sessao.deleteMany.mockResolvedValue({ count: 1 });
      mockPrismaService.usuario.update.mockResolvedValue({});
      (bcrypt.hash as jest.Mock).mockResolvedValue('nova-senha-hasheada');

      const resultado = await service.redefinirSenha(
        tokenRecuperacao,
        'novaSenha123',
      );

      expect(mockPrismaService.usuario.findUnique).toHaveBeenCalledWith({
        where: { tokenRecuperacaoSenha: tokenRecuperacao },
      });
      expect(mockPrismaService.sessao.deleteMany).toHaveBeenCalledWith({
        where: { usuarioId: 'user-id' },
      });
      expect(mockPrismaService.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-id' },
          data: expect.objectContaining({
            senha: 'nova-senha-hasheada',
            tokenRecuperacaoSenha: null,
            tokenRecuperacaoExpiraEm: null,
          }),
        }),
      );
      expect(
        mockMailService.enviarEmailRecuperacaoSenhaSucesso,
      ).toHaveBeenCalled();
      expect(resultado.message).toBe(
        'Senha redefinida com sucesso. Faça login novamente.',
      );
      expectTokensNotLogged([tokenRecuperacao]);
    });

    it('deve rejeitar se o token nao existir no banco sem expor o token nos logs', async () => {
      const tokenRecuperacao = 'token-recuperacao-inexistente-123';
      mockPrismaService.usuario.findUnique.mockResolvedValue(null);

      await expect(
        service.redefinirSenha(tokenRecuperacao, 'novaSenha123'),
      ).rejects.toThrow(NotFoundException);

      expectTokensNotLogged([tokenRecuperacao]);
    });

    it('deve rejeitar se o token estiver expirado, limpá-lo do banco e não expor nos logs', async () => {
      const dataPassada = new Date();
      dataPassada.setHours(dataPassada.getHours() - 1);
      const tokenRecuperacao = 'token-recuperacao-expirado-123';

      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          tokenRecuperacaoSenha: tokenRecuperacao,
          tokenRecuperacaoExpiraEm: dataPassada,
        }),
      );
      mockPrismaService.usuario.update.mockResolvedValue({});

      await expect(
        service.redefinirSenha(tokenRecuperacao, 'novaSenha123'),
      ).rejects.toThrow(BadRequestException);

      expect(mockPrismaService.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-id' },
          data: expect.objectContaining({
            tokenRecuperacaoSenha: null,
            tokenRecuperacaoExpiraEm: null,
          }),
        }),
      );
      expectTokensNotLogged([tokenRecuperacao]);
    });

    it('deve hashear a nova senha antes de salvar', async () => {
      const dataFutura = new Date();
      dataFutura.setHours(dataFutura.getHours() + 1);

      mockPrismaService.usuario.findUnique.mockResolvedValue(
        createMockUsuario({
          tokenRecuperacaoSenha: 'token-valido',
          tokenRecuperacaoExpiraEm: dataFutura,
        }),
      );
      mockPrismaService.sessao.deleteMany.mockResolvedValue({ count: 1 });
      mockPrismaService.usuario.update.mockResolvedValue({});
      (bcrypt.hash as jest.Mock).mockResolvedValue('senha-hasheada');

      await service.redefinirSenha('token-valido', 'novaSenha123');

      expect(bcrypt.hash).toHaveBeenCalledWith('novaSenha123', 10);
      const dadosSalvos =
        mockPrismaService.usuario.update.mock.calls[0][0].data;
      expect(dadosSalvos.senha).toBe('senha-hasheada');
      expect(dadosSalvos.senha).not.toBe('novaSenha123');
    });
  });

  describe('logOff', () => {
    it('deve deslogar o usuario com sucesso de todas as suas sessoes', async () => {
      mockPrismaService.sessao.deleteMany.mockResolvedValue({ count: 1 });
      const resultado = await service.logOff('user-id');
      expect(mockPrismaService.sessao.deleteMany).toHaveBeenCalledWith({
        where: { usuarioId: 'user-id' },
      });
      expect(resultado.message).toBe('LogOff realizado com sucesso');
    });

    it('deve retornar mensagem informativa quando usuario nao tem sessoes ativas', async () => {
      mockPrismaService.sessao.deleteMany.mockResolvedValue({ count: 0 });
      const resultado = await service.logOff('user-id');
      expect(mockPrismaService.sessao.deleteMany).toHaveBeenCalledWith({
        where: { usuarioId: 'user-id' },
      });
      expect(resultado.message).toBe('Usuario nao tem sessoes ativas');
    });
  });

  describe('logOut', () => {
    it('deve deslogar o usuario da sua sessão atual sem expor o refreshToken nos logs', async () => {
      const refreshToken = 'refresh-token-atual-123';
      mockPrismaService.sessao.deleteMany.mockResolvedValue({ count: 1 });

      const resultado = await service.logOut(refreshToken);

      expect(mockPrismaService.sessao.deleteMany).toHaveBeenCalledWith({
        where: { refreshToken },
      });
      expect(resultado.message).toBe('LogOut realizado com sucesso');
      expectTokensNotLogged([refreshToken]);
    });

    it('deve retornar mensagem informativa quando a sessao nao existir ou ja estiver encerrada sem expor o refreshToken nos logs', async () => {
      const refreshToken = 'refresh-token-invalido-123';
      mockPrismaService.sessao.deleteMany.mockResolvedValue({ count: 0 });

      const resultado = await service.logOut(refreshToken);

      expect(mockPrismaService.sessao.deleteMany).toHaveBeenCalledWith({
        where: { refreshToken },
      });
      expect(resultado.message).toBe('Sessão não encontrada ou já encerrada');
      expectTokensNotLogged([refreshToken]);
    });
  });

  describe('refreshToken', () => {
    it('deve rotacionar o refresh token com sucesso sem expor o token antigo ou novo nos logs', async () => {
      const dataFutura = new Date();
      dataFutura.setDate(dataFutura.getDate() + 7);
      const tokenAntigo = 'refresh-token-antigo-123';

      mockPrismaService.sessao.findFirst.mockResolvedValue({
        id: 'sessao-antiga-id',
        refreshToken: tokenAntigo,
        expiraEm: dataFutura,
        valido: true,
        usuario: createMockUsuario({ matricula: '01548379', email: 'j@t.com' }),
      });
      mockPrismaService.sessao.delete.mockResolvedValue({});
      mockPrismaService.sessao.create.mockResolvedValue({});

      const resultado = await service.refreshToken(tokenAntigo);

      expect(mockPrismaService.sessao.findFirst).toHaveBeenCalledWith({
        where: { refreshToken: tokenAntigo, valido: true },
        include: { usuario: true },
      });
      expect(mockPrismaService.sessao.delete).toHaveBeenCalledWith({
        where: { id: 'sessao-antiga-id' },
      });
      expect(resultado.accessToken).toBeDefined();
      expect(resultado.refreshToken).toBeDefined();
      expect(resultado.refreshToken).not.toBe(tokenAntigo);
      expectTokensNotLogged([
        tokenAntigo,
        resultado.accessToken,
        resultado.refreshToken,
      ]);
    });

    it('deve lançar erro se o refresh token não existir ou for inválido sem expor o token nos logs', async () => {
      const refreshToken = 'refresh-token-invalido-123';
      mockPrismaService.sessao.findFirst.mockResolvedValue(null);

      await expect(service.refreshToken(refreshToken)).rejects.toThrow(
        UnauthorizedException,
      );

      expectTokensNotLogged([refreshToken]);
    });

    it('deve invalidar a sessão e lançar erro se o refresh token estiver expirado sem expor o token nos logs', async () => {
      const dataPassada = new Date();
      dataPassada.setDate(dataPassada.getDate() - 1);
      const refreshToken = 'refresh-token-expirado-123';

      mockPrismaService.sessao.findFirst.mockResolvedValue({
        id: 'sessao-expirada-id',
        expiraEm: dataPassada,
        valido: true,
      });
      mockPrismaService.sessao.update.mockResolvedValue({});

      await expect(service.refreshToken(refreshToken)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(mockPrismaService.sessao.update).toHaveBeenCalledWith({
        where: { id: 'sessao-expirada-id' },
        data: { valido: false },
      });
      expectTokensNotLogged([refreshToken]);
    });
  });

  describe('validarSessao', () => {
    it('deve retornar ok e usuario sem senha se o refresh token for valido', async () => {
      const dataFutura = new Date();
      dataFutura.setDate(dataFutura.getDate() + 7);
      const refreshToken = 'refresh-token-valido-123';

      mockPrismaService.sessao.findFirst.mockResolvedValue({
        id: 'sessao-valida-id',
        refreshToken,
        expiraEm: dataFutura,
        valido: true,
        usuario: createMockUsuario({
          matricula: '01548379',
          senha: 'senha-hasheada',
          email: 'j@t.com',
        }),
      });

      const resultado = await service.validarSessao(refreshToken);

      expect(mockPrismaService.sessao.findFirst).toHaveBeenCalledWith({
        where: { refreshToken, valido: true },
        include: { usuario: true },
      });
      expect(resultado.ok).toBe(true);
      expect((resultado.usuario as any).senha).toBeUndefined();
      expect(resultado.usuario.nome).toBe('João');
      expectTokensNotLogged([refreshToken]);
    });

    it('deve lançar erro se o refresh token não existir ou for inválido sem expor o token nos logs', async () => {
      const refreshToken = 'refresh-token-invalido-123';
      mockPrismaService.sessao.findFirst.mockResolvedValue(null);

      await expect(service.validarSessao(refreshToken)).rejects.toThrow(
        UnauthorizedException,
      );

      expectTokensNotLogged([refreshToken]);
    });

    it('deve invalidar a sessão e lançar erro se o refresh token estiver expirado sem expor o token nos logs', async () => {
      const dataPassada = new Date();
      dataPassada.setDate(dataPassada.getDate() - 1);
      const refreshToken = 'refresh-token-expirado-123';

      mockPrismaService.sessao.findFirst.mockResolvedValue({
        id: 'sessao-expirada-id',
        expiraEm: dataPassada,
        valido: true,
      });
      mockPrismaService.sessao.update.mockResolvedValue({});

      await expect(service.validarSessao(refreshToken)).rejects.toThrow(
        UnauthorizedException,
      );

      expect(mockPrismaService.sessao.update).toHaveBeenCalledWith({
        where: { id: 'sessao-expirada-id' },
        data: { valido: false },
      });
      expectTokensNotLogged([refreshToken]);
    });
  });
});
