import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { PlanCompra } from '../compras/plan-compra.entity.js';

// Qué menú toca cada día del plan de la OPF.
@Entity('plan_dias')
export class PlanDia {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne('PlanCompra', 'dias', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plan_id' })
  plan: PlanCompra;

  @Column({ type: 'date' })
  fecha: string;

  @Column({ name: 'opcion_codigo', length: 20 })
  opcionCodigo: string;
}
