import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { SessionApplicationDto } from './session-application.dto';

export class GoogleCallbackDto extends SessionApplicationDto {
  @ApiProperty()
  @IsString()
  accessToken!: string;
}
