import {
    Entity, PrimaryGeneratedColumn, Column,
    CreateDateColumn, ManyToOne, JoinColumn, OneToMany
} from 'typeorm';
import { Proveedor } from './proveedor.entity.js';
import { Usuario } from '../users/usuario.entity.js';
import type { ItemCompra } from './item-compra.entity.js';

export enum EstadoCompra {
    REGISTRADA = 'registrada',
    VERIFICADA = 'verificada',
    RECHAZADA = 'rechazada',
}

@Entity('compras_realizadas')
export class CompraRealizada {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @ManyToOne('PlanCompra', { eager: true })
    @JoinColumn({ name: 'plan_id' })
    plan: any;

    @ManyToOne(() => Proveedor, { nullable: true, eager: true })
    @JoinColumn({ name: 'proveedor_id' })
    proveedor: Proveedor;

    @ManyToOne(() => Usuario, { eager: false })
    @JoinColumn({ name: 'usuario_id' })
    usuario: Usuario;

    @Column({ name: 'fecha_compra', type: 'date' })
    fechaCompra: string;

    @Column({ name: 'total_gastado_q', type: 'numeric', precision: 12, scale: 2 })
    totalGastadoQ: number;

    @Column({ name: 'numero_factura', nullable: true, length: 60 })
    numeroFactura: string;

    @Column({ name: 'imagen_factura', nullable: true, type: 'text' })
    imagenFactura: string;

    @Column({ name: 'factura_nombre_original', nullable: true, length: 255 })
    facturaNombreOriginal: string;

    @Column({ name: 'factura_mime_type', nullable: true, length: 100 })
    facturaMimeType: string;

    @Column({ name: 'factura_tamano_bytes', type: 'bigint', nullable: true })
    facturaTamanoBytes: number;

    // El archivo vive en la base: el disco de Render se borra en cada despliegue.
    @Column({ name: 'factura_contenido', type: 'bytea', nullable: true, select: false })
    facturaContenido: Buffer | null;

    @Column({ name: 'autorizacion_fel', type: 'varchar', length: 60, nullable: true })
    autorizacionFel: string | null;

    @Column({ name: 'recibido_en', type: 'timestamptz', nullable: true })
    recibidoEn: Date | null;

    @ManyToOne(() => Usuario, { nullable: true })
    @JoinColumn({ name: 'recibido_por' })
    recibidoPor: Usuario | null;

    @Column({ name: 'recepcion_conforme', type: 'boolean', nullable: true })
    recepcionConforme: boolean | null;

    @Column({ name: 'recepcion_observaciones', type: 'text', nullable: true })
    recepcionObservaciones: string | null;

    @ManyToOne(() => Usuario, { nullable: true })
    @JoinColumn({ name: 'revisado_por' })
    revisadoPor: Usuario | null;

    @Column({ name: 'revisado_en', type: 'timestamptz', nullable: true })
    revisadoEn: Date | null;

    @Column({ name: 'motivo_rechazo', type: 'text', nullable: true })
    motivoRechazo: string | null;

    @Column({ type: 'enum', enum: EstadoCompra, default: EstadoCompra.REGISTRADA })
    estado: EstadoCompra;

    @Column({ nullable: true, type: 'text' })
    observaciones: string;

    @OneToMany('ItemCompra', 'compra', { cascade: true, eager: true })
    items: ItemCompra[];

    @CreateDateColumn({ name: 'registrado_en', type: 'timestamptz' })
    registradoEn: Date;
}