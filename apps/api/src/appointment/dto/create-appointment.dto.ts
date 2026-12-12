import { IsString, IsOptional, IsEnum, IsArray, IsBoolean } from 'class-validator';
import { AppointmentType } from '@medinexa/types';

export class CreateAppointmentDto {
  @IsOptional()
  @IsString()
  patientId?: string;

  @IsString()
  doctorId!: string;

  @IsOptional()
  @IsString()
  facilityId?: string;

  @IsOptional()
  @IsString()
  departmentId?: string;

  @IsOptional()
  @IsString()
  specialtyId?: string;

  @IsString()
  appointmentDate!: string;

  @IsString()
  startTime!: string;

  @IsString()
  endTime!: string;

  @IsEnum(AppointmentType)
  type!: AppointmentType;

  @IsString()
  reason!: string;

  @IsOptional()
  @IsString()
  symptoms?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  attachmentIds?: string[];

  @IsOptional()
  @IsBoolean()
  requirePayment?: boolean;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
