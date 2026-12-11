import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type DecisionIa = 'pendiente' | 'aceptada' | 'editada' | 'rechazada' | 'error';

// Cada uso de IA queda registrado: qué se envió, qué respondió y qué decidió la persona.
@Entity('ia_registros')
export class IaRegistro {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 40 })
  tipo: string;

  @Column({ length: 60 })
  modelo: string;

  @Column({ name: 'menu_id', type: 'uuid', nullable: true })
  menuId: string | null;

  @Column({ name: 'documento_nombre', type: 'varchar', length: 255, nullable: true })
  documentoNombre: string | null;

  @Column({ name: 'documento_sha256', type: 'char', length: 64, nullable: true })
  documentoSha256: string | null;

  @Column({ name: 'documento_bytes', type: 'bigint', nullable: true })
  documentoBytes: number | null;

  @Column({ name: 'instrucciones_version', length: 20 })
  instruccionesVersion: string;

  @Column({ type: 'jsonb', nullable: true })
  respuesta: unknown;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @Column({ name: 'tokens_entrada', type: 'int', nullable: true })
  tokensEntrada: number | null;

  @Column({ name: 'tokens_salida', type: 'int', nullable: true })
  tokensSalida: number | null;

  @Column({ type: 'varchar', length: 20, default: 'pendiente' })
  decision: DecisionIa;

  @Column({ name: 'decidido_por', type: 'uuid', nullable: true })
  decididoPor: string | null;

  @Column({ name: 'decidido_en', type: 'timestamptz', nullable: true })
  decididoEn: Date | null;

  @Column({ name: 'creado_por', type: 'uuid', nullable: true })
  creadoPor: string | null;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;
}
