import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SessionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  user_id!: string;

  @ApiProperty({ format: 'uuid' })
  application_id!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  login_at!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  logout_at!: Date | null;

  @ApiProperty({ type: String, nullable: true })
  ip!: string | null;

  @ApiProperty({ type: String, nullable: true })
  user_agent!: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  active!: boolean | null;
}

export class SessionWithEmailResponseDto extends SessionResponseDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  user_email!: string | null;
}
