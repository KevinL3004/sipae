import {
    Entity, PrimaryGeneratedColumn, Column,
    CreateDateColumn, ManyToOne, JoinColumn
} from 'typeorm';
import { Escuela } from '../escuelas/escuela.entity.js';

@Entity('proveedores')
export class Proveedor {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @ManyToOne(() => Escuela, { eager: false })
    @JoinColumn({ name: 'escuela_id' })
    escuela: Escuela;

    @Column({ length: 200 })
    nombre: string;

    @Column({ nullable: true, length: 150 })
    contacto: string;

    @Column({ nullable: true, length: 30 })
    telefono: string;

    @Column({ nullable: true, length: 30 })
    nit: string;

    @Column({ name: 'productos_que_provee', nullable: true, type: 'text' })
    productosQueProvee: string;

    // Agricultor familiar acreditado por MAGA (Reglamento art. 20 y 21).
    @Column({ name: 'acreditado_maga', default: false })
    acreditadoMaga: boolean;

    @Column({ type: 'varchar', length: 100, nullable: true })
    municipio: string | null;

    @Column({ default: true })
    activo: boolean;

    @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
    creadoEn: Date;
}