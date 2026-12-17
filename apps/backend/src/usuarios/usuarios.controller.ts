import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UsuariosService } from './usuarios.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AtualizarPerfilDto } from './dto/atualizar-perfil.dto';

interface UsuarioAutenticado {
  id: string;
}

@Controller('usuarios')
export class UsuariosController {
  private readonly logger = new Logger(UsuariosController.name);
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get('me')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async buscarPerfil(@CurrentUser() user: UsuarioAutenticado) {
    this.logger.log(`[AUDIT] Usuário ${user.id} consultou o próprio perfil.`);
    return this.usuariosService.buscarPerfil(user.id);
  }

  @Patch('me')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async atualizarPerfil(
    @CurrentUser() user: UsuarioAutenticado,
    @Body() dto: AtualizarPerfilDto,
  ) {
    const campos = Object.keys(dto ?? {});
    this.logger.log(
      `[AUDIT] Usuário ${user.id} solicitou atualização de perfil. Campos: ${campos.length > 0 ? campos.join(', ') : 'nenhum'}.`,
    );
    return this.usuariosService.atualizarPerfil(user.id, dto);
  }
}
