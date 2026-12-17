import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cargo, Curso, Genero, type UsuarioResumo } from '@lauf/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AtualizarPerfilDto } from './dto/atualizar-perfil.dto';

const USUARIO_RESUMO_SELECT = {
  id: true,
  nome: true,
  email: true,
  matricula: true,
  telefone: true,
  cargo: true,
  curso: true,
  genero: true,
} as const;

interface UsuarioResumoRegistro {
  id: string;
  nome: string;
  email: string;
  matricula: string;
  telefone: string;
  cargo: string;
  curso: string;
  genero: string;
}

@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);
  constructor(private readonly prisma: PrismaService) {}

  private toUsuarioResumo(usuario: UsuarioResumoRegistro): UsuarioResumo {
    return {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      matricula: usuario.matricula,
      telefone: usuario.telefone,
      cargo: usuario.cargo as Cargo,
      curso: usuario.curso as Curso,
      genero: usuario.genero as Genero,
    };
  }

  private getPrismaErrorCode(error: unknown): string | undefined {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      return error.code;
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof (error as { code?: unknown }).code === 'string'
    ) {
      return (error as { code: string }).code;
    }

    return undefined;
  }

  async buscarPerfil(usuarioId: string): Promise<UsuarioResumo> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: USUARIO_RESUMO_SELECT,
    });

    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado.');
    }

    return this.toUsuarioResumo(usuario);
  }

  async atualizarPerfil(
    usuarioId: string,
    dto: AtualizarPerfilDto,
  ): Promise<UsuarioResumo> {
    const data: Prisma.UsuarioUpdateInput = {};

    if (dto.nome != null) {
      data.nome = dto.nome.trim();
    }
    if (dto.telefone != null) {
      data.telefone = dto.telefone;
    }
    if (dto.curso != null) {
      data.curso = dto.curso;
    }
    if (dto.genero != null) {
      data.genero = dto.genero;
    }

    if (Object.keys(data).length === 0) {
      return this.buscarPerfil(usuarioId);
    }

    try {
      const usuarioAtualizado = await this.prisma.usuario.update({
        where: { id: usuarioId },
        data,
        select: USUARIO_RESUMO_SELECT,
      });

      return this.toUsuarioResumo(usuarioAtualizado);
    } catch (error: unknown) {
      const code = this.getPrismaErrorCode(error);

      if (code === 'P2002') {
        this.logger.warn(
          `[WARN] Conflito de unicidade ao atualizar perfil do usuário ${usuarioId}.`,
        );
        throw new ConflictException(
          'Este telefone já está em uso por outro usuário.',
        );
      }

      if (code === 'P2025') {
        throw new NotFoundException('Usuário não encontrado.');
      }

      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error(
        `[ERRO] Falha ao atualizar perfil do usuário ${usuarioId}${code ? ` (código ${code})` : ''}.`,
      );
      throw error;
    }
  }
}
