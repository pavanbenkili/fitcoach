import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CustomPlanExerciseDto {
  @IsString()
  exerciseId: string;

  @IsInt() @Min(1) @Max(10)
  sets: number;

  @IsInt() @Min(1) @Max(100)
  targetReps: number;

  @IsInt() @Min(0) @Max(600)
  restSeconds: number;
}

export class CustomPlanDayDto {
  /** 0 = Monday ... 6 = Sunday */
  @IsInt() @Min(0) @Max(6)
  weekday: number;

  @IsString() @MinLength(1) @MaxLength(60)
  name: string;

  @IsString() @MaxLength(120)
  focus: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => CustomPlanExerciseDto)
  exercises: CustomPlanExerciseDto[];
}

export class CreateCustomPlanDto {
  @IsString() @MinLength(2) @MaxLength(80)
  name: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @ValidateNested({ each: true }) @Type(() => CustomPlanDayDto)
  days: CustomPlanDayDto[];
}
