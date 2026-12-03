import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class StartWorkoutDto {
  @IsString()
  planDayId: string;

  @IsOptional()
  @IsIn(['auto', 'normal'])
  mode?: 'auto' | 'normal';
}

export class UpdateSetDto {
  /** Target reps (or seconds) for this set. */
  @IsOptional() @IsInt() @Min(0) @Max(7200)
  targetReps?: number;

  /** Actual reps, or seconds for time based exercises. */
  @IsOptional() @IsInt() @Min(0) @Max(7200)
  actualReps?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(1000)
  actualWeightKg?: number | null;

  @IsOptional() @IsBoolean()
  completed?: boolean;
}

export class FinishWorkoutDto {
  @IsOptional() @IsString() @MaxLength(1000)
  notes?: string;
}
