import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

const MUSCLES = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
  'cardio',
] as const;

export class CreateExerciseDto {
  @IsString() @MinLength(2) @MaxLength(80)
  name: string;

  @IsIn(MUSCLES as unknown as string[])
  muscle: string;

  /** Comma-separated keys, or "bodyweight". */
  @IsOptional() @IsString() @MaxLength(120)
  equipment?: string;

  @IsOptional() @IsIn(['beginner', 'intermediate', 'advanced'])
  difficulty?: string;

  @IsOptional() @IsBoolean()
  compound?: boolean;

  @IsOptional() @IsBoolean()
  weighted?: boolean;

  @IsOptional() @IsInt() @Min(1) @Max(10)
  defaultSets?: number;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  defaultReps?: number;

  @IsOptional() @IsInt() @Min(0) @Max(600)
  defaultRestSeconds?: number;
}

export class UpdateExerciseDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(80)
  name?: string;

  @IsOptional() @IsIn(MUSCLES as unknown as string[])
  muscle?: string;

  @IsOptional() @IsString() @MaxLength(120)
  equipment?: string;

  @IsOptional() @IsBoolean()
  weighted?: boolean;

  @IsOptional() @IsInt() @Min(1) @Max(10)
  defaultSets?: number;

  @IsOptional() @IsInt() @Min(1) @Max(100)
  defaultReps?: number;

  @IsOptional() @IsInt() @Min(0) @Max(600)
  defaultRestSeconds?: number;
}
