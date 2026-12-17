import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SessionApplicationDto {
  @ApiProperty({
    example: 'app_aim',
    description: 'Código de la aplicación cliente que inicia la sesión',
    maxLength: 50,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  applicationCode!: string;
}
