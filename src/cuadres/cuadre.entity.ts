import {
    Entity, PrimaryGeneratedColumn, Column,
    ManyToOne, JoinColumn, CreateDateColumn
} from 'typeorm';
import { Escuela } from '../escuelas/escuela.entity.js';
import { AsignacionPresupuesto } from '../compras/asignacion-presupuesto.entity.js';
import { Usuario } from '../users/usuario.entity.js';
import type { ResultadoCuadre } from './cuadre-calculo.js';

// borrador: la OPF lo revisa. enviada: el director lo cerró y lo mandó a la técnico.
// aprobada: la técnico lo recibió. observada: la técnico lo devolvió con observaciones.
export enum EstadoCuadre {
    BORRADOR = 'borrador',
    ENVIADA = 'enviada',
    APROBADA = 'aprobada',
    OBSERVADA = 'observada',
}

export interface PasoCuadre {
    estado: EstadoCuadre;
    usuarioId: string;
    nombre: string;
    en: string;
    observaciones?: string;
}

// La tabla se sigue llamando liquidaciones; en el sistema es el cuadre del periodo.
@Entity('liquidaciones')
export class Cuadre {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @ManyToOne(() => Escuela, { eager: true })
    @JoinColumn({ name: 'escuela_id' })
    escuela: Escuela;

    @ManyToOne(() => AsignacionPresupuesto, { eager: true })
    @JoinColumn({ name: 'asignacion_id' })
    asignacion: AsignacionPresupuesto;

    @ManyToOne(() => Usuario, { eager: false })
    @JoinColumn({ name: 'generado_por' })
    generadoPor: Usuario;

    @Column({ name: 'periodo_inicio', type: 'date' })
    periodoInicio: string;

    @Column({ name: 'periodo_fin', type: 'date' })
    periodoFin: string;

    @Column({ name: 'total_asignado_q', type: 'numeric', precision: 12, scale: 2 })
    totalAsignadoQ: number;

    @Column({ name: 'total_gastado_q', type: 'numeric', precision: 12, scale: 2, default: 0 })
    totalGastadoQ: number;

    @Column({
        name: 'saldo_q', type: 'numeric', precision: 12, scale: 2,
        generatedType: 'STORED',
        asExpression: 'ROUND(total_asignado_q - total_gastado_q, 2)',
        nullable: true,
    })
    saldoQ: number;

    @Column({ type: 'enum', enum: EstadoCuadre, enumName: 'estado_liquidacion', default: EstadoCuadre.BORRADOR })
    estado: EstadoCuadre;

    @Column({ name: 'url_pdf', nullable: true, type: 'text' })
    urlPdf: string | null;

    // Observaciones de la técnico la última vez que lo devolvió.
    @Column({ nullable: true, type: 'text' })
    observaciones: string | null;

    // Cuadre congelado al cerrarlo: lo que recibe la técnico no cambia aunque cambien las compras.
    @Column({ type: 'jsonb', nullable: true })
    detalle: ResultadoCuadre | null;

    // Cada cambio de estado, con quién y cuándo. Nada se borra.
    @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
    historial: PasoCuadre[];

    @Column({ name: 'cerrado_por', type: 'uuid', nullable: true })
    cerradoPor: string | null;

    @Column({ name: 'revisado_por', type: 'uuid', nullable: true })
    revisadoPor: string | null;

    @Column({ name: 'revisado_en', type: 'timestamptz', nullable: true })
    revisadoEn: Date | null;

    @CreateDateColumn({ name: 'generado_en', type: 'timestamptz' })
    generadoEn: Date;

    @Column({ name: 'enviado_en', type: 'timestamptz', nullable: true })
    enviadoEn: Date | null;
}
