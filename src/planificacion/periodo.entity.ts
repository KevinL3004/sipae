import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// Periodo de entrega que crea la técnico: fechas y días efectivos con alimentación.
@Entity('periodos')
export class Periodo {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'smallint' })
  anio: number;

  @Column({ length: 120 })
  nombre: string;

  @Column({ name: 'fecha_inicio', type: 'date' })
  fechaInicio: string;

  @Column({ name: 'fecha_fin', type: 'date' })
  fechaFin: string;

  @Column({ name: 'dias_efectivos', type: 'smallint' })
  diasEfectivos: number;

  // Porcentaje mínimo del gasto en agricultura familiar (Ley art. 15: 50 %; menús 2026: 70 %).
  @Column({ name: 'minimo_agricultura_familiar', type: 'smallint', default: 50 })
  minimoAgriculturaFamiliar: number;

  @Column({ default: true })
  activo: boolean;

  @Column({ name: 'creado_por', type: 'uuid', nullable: true })
  creadoPor: string | null;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @UpdateDateColumn({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;
}
