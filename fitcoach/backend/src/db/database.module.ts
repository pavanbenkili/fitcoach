import { Global, Module } from '@nestjs/common';
import { TypeOrmModule, TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ENTITIES } from './entities';

/**
 * SQLite via sql.js (pure JS/WASM — no native build step).
 * The DB file is loaded into memory and auto-saved on changes.
 *
 * `synchronize: true` creates/updates tables automatically. That is great for development;
 * for production, switch it off and use TypeORM migrations.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: (): TypeOrmModuleOptions => {
        const file = (process.env.DATABASE_URL || 'fitcoach.db').replace(/^file:/, '');
        const synchronize = process.env.DB_SYNC !== 'false';
        return {
          type: 'sqljs',
          location: file,
          autoSave: true,
          entities: ENTITIES,
          synchronize,
        };
      },
    }),
    TypeOrmModule.forFeature(ENTITIES),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
