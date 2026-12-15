import { Test, TestingModule } from '@nestjs/testing';
import {
  INestApplication,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SolicitacoesService } from '../usuarios/solicitacoes.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RedefinirSenhaDto } from './dto/redefinir-senha.dto';
import { SolicitarInscricaoDto } from './dto/solicitar-inscricao.dto';
import { LoginDto } from './dto/login.dto';
import { ConcluirCadastroDto } from './dto/concluir-cadastro.dto';
import { RecuperarSenhaDto } from './dto/recuperar-senha.dto';

const mockResponse = () => {
  const res: any = {};
  res.cookie = jest.fn().mockReturnValue(res);
  res.clearCookie = jest.fn().mockReturnValue(res);
  return res;
};

const mockRequest = (cookies: any = {}) => {
  return { cookies } as any;
};

const mockSolicitacoesService = {
  solicitarInscricao: jest.fn(),
  aprovarSolicitacao: jest.fn(),
  rejeitarSolicitacao: jest.fn(),
};

const mockAuthService = {
  login: jest.fn(),
  refreshToken: jest.fn(),
  concluirCadastro: jest.fn(),
  solicitarRecuperacaoSenha: jest.fn(),
  redefinirSenha: jest.fn(),
  logOff: jest.fn(),
  logOut: jest.fn(),
  validarSessao: jest.fn(),
};

describe('AuthController', () => {
  let controller: AuthController;
  let authService: typeof mockAuthService;
  let solicitacoesService: typeof mockSolicitacoesService;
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

    mockSolicitacoesService.solicitarInscricao.mockResolvedValue({
      message: 'Sucesso',
      id: '123',
    });
    mockSolicitacoesService.aprovarSolicitacao.mockResolvedValue({
      message: 'Aprovada',
    });
    mockSolicitacoesService.rejeitarSolicitacao.mockResolvedValue({
      message: 'Rejeitada',
    });

    mockAuthService.login.mockResolvedValue({
      accessToken: 'token',
      refreshToken: 'ref',
      usuario: { id: 'user-1' },
    });
    mockAuthService.refreshToken.mockResolvedValue({
      accessToken: 'novo-token',
      refreshToken: 'novo-ref',
      usuario: { id: 'user-1' },
    });
    mockAuthService.concluirCadastro.mockResolvedValue({
      message: 'Cadastro concluido',
    });
    mockAuthService.solicitarRecuperacaoSenha.mockResolvedValue({
      message: 'Email enviado',
    });
    mockAuthService.redefinirSenha.mockResolvedValue({
      message: 'Senha redefinida',
    });
    mockAuthService.logOff.mockResolvedValue({ message: 'Logoff realizado' });
    mockAuthService.logOut.mockResolvedValue({ message: 'Logout realizado' });
    mockAuthService.validarSessao.mockResolvedValue({ ok: true, usuario: {} });

    loggerSpies = [
      jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
      jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined),
    ];

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: SolicitacoesService,
          useValue: mockSolicitacoesService,
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get(AuthService);
    solicitacoesService = module.get(SolicitacoesService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('deve chamar o metodo de solicitarInscricao do service', async () => {
    const dto: SolicitarInscricaoDto = {
      nome: 'Teste',
      matricula: '12345678',
      email: 'teste@teste.com',
      telefone: '85989694059',
      curso: 'ENGENHARIA_DA_COMPUTACAO',
      cargoPretendido: 'COORDENADOR',
      genero: 'MASCULINO',
    };

    const resultado = await controller.solicitarInscricao(dto);

    expect(solicitacoesService.solicitarInscricao).toHaveBeenCalledWith(dto);
    expect(resultado).toEqual({ message: 'Sucesso', id: '123' });
  });

  it('deve chamar o metodo de aprovarSolicitacao do service', async () => {
    const id = 'ID-Aprovado';
    const mockUser = {
      nome: 'Admin',
      email: 'admin@lauf.com',
      matricula: '11111111',
    };

    await controller.aprovarSolicitacao(id, mockUser);

    expect(solicitacoesService.aprovarSolicitacao).toHaveBeenCalledWith(
      id,
      'Admin (admin@lauf.com - 11111111)',
    );
  });

  it('deve chamar o metodo de rejeitarSolicitacao do service', async () => {
    const id = 'ID-Rejeitado';
    const mockUser = {
      nome: 'Admin',
      email: 'admin@lauf.com',
      matricula: '11111111',
    };

    await controller.rejeitarSolicitacao(id, mockUser);

    expect(solicitacoesService.rejeitarSolicitacao).toHaveBeenCalledWith(
      id,
      'Admin (admin@lauf.com - 11111111)',
    );
  });

  it('deve chamar o metodo de login do service', async () => {
    const dto: LoginDto = { matricula: '12345678', senha: '[PASSWORD]' };
    const res = mockResponse();

    const resultado = await controller.login(dto, res);

    expect(authService.login).toHaveBeenCalledWith(dto);
    expect(res.cookie).toHaveBeenCalledTimes(2);
    expect(resultado.message).toBe('Login realizado com sucesso');
  });

  it('deve chamar refreshToken do service, atualizar cookies e não expor o token nos logs', async () => {
    const refreshToken = 'refresh-token-controller-123';
    const req = mockRequest({ refreshToken });
    const res = mockResponse();

    const resultado = await controller.refreshToken(req, res);

    expect(authService.refreshToken).toHaveBeenCalledWith(refreshToken);
    expect(res.cookie).toHaveBeenCalledTimes(2);
    expect(resultado.message).toBe('Tokens atualizados com sucesso');
    expectTokensNotLogged([refreshToken]);
  });

  it('deve rejeitar refreshToken quando o cookie nao for fornecido', async () => {
    const req = mockRequest({});
    const res = mockResponse();

    await expect(controller.refreshToken(req, res)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(authService.refreshToken).not.toHaveBeenCalled();
  });

  it('deve chamar o metodo concluirCadastro do service sem expor tokenRegistro nos logs', async () => {
    const dto: ConcluirCadastroDto = {
      tokenRegistro: 'token-registro-controller-123',
      senha: 'SenhaForte123!',
    };

    const resultado = await controller.concluirCadastro(dto);

    expect(authService.concluirCadastro).toHaveBeenCalledWith(dto);
    expect(resultado).toEqual({ message: 'Cadastro concluido' });
    expectTokensNotLogged([dto.tokenRegistro]);
  });

  it('deve chamar o metodo de solicitarRecuperacaoSenha do service', async () => {
    const dto: RecuperarSenhaDto = {
      email: 'teste@teste.com',
      matricula: '12345678',
    };

    const resultado = await controller.solicitarRecuperacaoSenha(dto);

    expect(authService.solicitarRecuperacaoSenha).toHaveBeenCalledWith(dto);
    expect(resultado).toEqual({ message: 'Email enviado' });
  });

  it('deve chamar o metodo de redefinirSenha do service sem expor tokenRecuperacaoSenha nos logs', async () => {
    const dto: RedefinirSenhaDto = {
      tokenRecuperacaoSenha: 'token-recuperacao-controller-123',
      novaSenha: 'novaSenha',
    };

    const resultado = await controller.redefinirSenha(dto);

    expect(authService.redefinirSenha).toHaveBeenCalledWith(
      dto.tokenRecuperacaoSenha,
      dto.novaSenha,
    );
    expect(resultado).toEqual({ message: 'Senha redefinida' });
    expectTokensNotLogged([dto.tokenRecuperacaoSenha]);
  });

  it('deve exigir JwtAuthGuard na rota logoff', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      AuthController.prototype.logoff,
    );

    expect(guards).toBeDefined();
    expect(guards).toContain(JwtAuthGuard);
  });

  it('deve chamar o metodo de logoff do service com user.id e limpar cookies', async () => {
    const user = { id: 'user-id-123' };
    const res = mockResponse();

    const resultado = await controller.logoff(user, res);

    expect(authService.logOff).toHaveBeenCalledWith(user.id);
    expect(res.clearCookie).toHaveBeenCalledWith('accessToken');
    expect(res.clearCookie).toHaveBeenCalledWith('refreshToken');
    expect(resultado).toEqual({ message: 'Logoff realizado' });
  });

  it('deve limpar cookies e chamar logOut quando houver refreshToken sem expor nos logs', async () => {
    const refreshToken = 'refresh-token-logout-123';
    const req = mockRequest({ refreshToken });
    const res = mockResponse();

    const resultado = await controller.logout(req, res);

    expect(res.clearCookie).toHaveBeenCalledWith('accessToken');
    expect(res.clearCookie).toHaveBeenCalledWith('refreshToken');
    expect(authService.logOut).toHaveBeenCalledWith(refreshToken);
    expect(resultado).toEqual({ message: 'Logout realizado' });
    expectTokensNotLogged([refreshToken]);
  });

  it('deve limpar cookies e retornar mensagem local no logout quando nao houver refreshToken', async () => {
    const req = mockRequest({});
    const res = mockResponse();

    const resultado = await controller.logout(req, res);

    expect(res.clearCookie).toHaveBeenCalledWith('accessToken');
    expect(res.clearCookie).toHaveBeenCalledWith('refreshToken');
    expect(authService.logOut).not.toHaveBeenCalled();
    expect(resultado).toEqual({ message: 'Logout realizado localmente' });
  });

  it('deve chamar o metodo validarSessao do service sem expor refreshToken nos logs', async () => {
    const refreshToken = 'meu-refresh-token';
    const req = mockRequest({ refreshToken });

    await controller.validarSessao(req);

    expect(authService.validarSessao).toHaveBeenCalledWith(refreshToken);
    expectTokensNotLogged([refreshToken]);
  });
});

describe('AuthController (HTTP - POST /auth/logoff)', () => {
  const testSecret = 'test-jwt-secret-para-logoff';
  let app: INestApplication;
  let jwtService: JwtService;
  let originalJwtSecret: string | undefined;

  beforeAll(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = testSecret;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({
          secret: testSecret,
          signOptions: { expiresIn: '15m' },
        }),
      ],
      controllers: [AuthController],
      providers: [
        JwtStrategy,
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: SolicitacoesService,
          useValue: mockSolicitacoesService,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    await app.init();

    jwtService = moduleFixture.get(JwtService);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    mockAuthService.logOff.mockResolvedValue({ message: 'Logoff realizado' });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
  });

  it('deve retornar 401 Unauthorized sem cookie JWT valido mesmo com usuarioId no body', async () => {
    await request(app.getHttpServer())
      .post('/auth/logoff')
      .send({ usuarioId: 'vitima-id-999' })
      .expect(401);

    expect(mockAuthService.logOff).not.toHaveBeenCalled();
  });

  it('deve autenticar via cookie JWT, ignorar usuarioId do body e limpar cookies', async () => {
    const token = jwtService.sign({
      sub: 'usuario-jwt-123',
      nome: 'Aluno Teste',
      matricula: '25047381',
      cargo: 'ALUNO',
    });

    const response = await request(app.getHttpServer())
      .post('/auth/logoff')
      .set('Cookie', [`accessToken=${token}`])
      .send({ usuarioId: 'vitima-id-999' })
      .expect(200);

    expect(mockAuthService.logOff).toHaveBeenCalledWith('usuario-jwt-123');
    expect(mockAuthService.logOff).not.toHaveBeenCalledWith('vitima-id-999');
    expect(response.body).toEqual({ message: 'Logoff realizado' });

    const setCookies = response.headers['set-cookie'] as unknown as string[];
    expect(setCookies).toBeDefined();
    expect(
      setCookies.some((cookie) => cookie.startsWith('accessToken=;')),
    ).toBe(true);
    expect(
      setCookies.some((cookie) => cookie.startsWith('refreshToken=;')),
    ).toBe(true);
  });
});
