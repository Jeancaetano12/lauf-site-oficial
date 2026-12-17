import {
  IsEnum,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { Curso, Genero } from '@lauf/shared';

export class AtualizarPerfilDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsString({ message: 'O nome deve ser uma string.' })
  @IsNotEmpty({ message: 'O nome é obrigatório.' })
  @Matches(/^\s*(?!([A-Za-zÀ-ÿ])\1+\s*$)[A-Za-zÀ-ÿ]+(?:\s+[A-Za-zÀ-ÿ]+)*\s*$/, {
    message:
      'O nome deve conter apenas letras e espaços, e não deve conter letras repetidas em sequência.',
  })
  nome?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsString({ message: 'O telefone deve ser uma string' })
  @IsNotEmpty({ message: 'O telefone é obrigatório' })
  @MinLength(11, { message: 'O telefone deve ter pelo menos 11 caracteres.' })
  @MaxLength(11, { message: 'O telefone deve ter no máximo 11 caracteres.' })
  @Matches(/^(?!(\d)\1+$)([1-9]{2})(9\d{8})$/, {
    message: 'O telefone deve conter apenas números.',
  })
  telefone?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(Curso, { message: 'Curso inválido.' })
  curso?: Curso;

  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(Genero, { message: 'Genero inválido.' })
  genero?: Genero;
}
