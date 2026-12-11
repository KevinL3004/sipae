import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

// Monto diario por estudiante según el nivel (configurable).
@Entity('montos_nivel')
export class MontoNivel {
  @PrimaryColumn({ length: 20 })
  nivel: string;

  @Column({ name: 'monto_diario_q', type: 'numeric', precision: 8, scale: 2 })
  montoDiarioQ: string;

  @UpdateDateColumn({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;
}
