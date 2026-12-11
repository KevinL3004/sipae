import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

// Aviso para una persona: recordatorios que se recalculan y avisos de algo que pasó.
@Entity('notificaciones')
@Index(['usuarioId', 'clave'], { unique: true })
export class Notificacion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'usuario_id', type: 'uuid' })
  usuarioId: string;

  @Column({ name: 'escuela_id', type: 'uuid', nullable: true })
  escuelaId: string | null;

  @Column({ type: 'varchar', length: 40 })
  tipo: string;

  // Identifica el aviso para no repetirlo, por ejemplo "recepcion:<id de la compra>".
  @Column({ type: 'varchar', length: 120 })
  clave: string;

  @Column({ type: 'varchar', length: 200 })
  titulo: string;

  @Column({ type: 'text' })
  mensaje: string;

  // Ruta del frontend a donde lleva el aviso.
  @Column({ type: 'varchar', length: 120 })
  enlace: string;

  @Column({ name: 'leida_en', type: 'timestamptz', nullable: true })
  leidaEn: Date | null;

  // Un recordatorio se resuelve solo cuando ya no hace falta (por ejemplo, ya se registró la recepción).
  @Column({ name: 'resuelta_en', type: 'timestamptz', nullable: true })
  resueltaEn: Date | null;

  @Column({ name: 'correo_enviado_en', type: 'timestamptz', nullable: true })
  correoEnviadoEn: Date | null;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;
}
