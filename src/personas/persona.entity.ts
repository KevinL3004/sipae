import {
  Entity, PrimaryGeneratedColumn, Column, OneToMany,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';
import type { Usuario } from '../users/usuario.entity.js';

// Datos de la gente. Una persona puede tener varios usuarios (por ejemplo, OPF en una escuela y docente en otra).
@Entity('personas')
export class Persona {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 100 })
  nombres: string;

  @Column({ length: 100, default: '' })
  apellidos: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  telefono: string | null;

  // Correo de contacto. El correo para entrar y recuperar la contraseña está en el usuario.
  @Column({ type: 'varchar', length: 150, nullable: true })
  correo: string | null;

  @Column({ default: true })
  activo: boolean;

  @OneToMany('Usuario', 'persona')
  usuarios?: Usuario[];

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @UpdateDateColumn({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;
}

export function nombreDe(p: Pick<Persona, 'nombres' | 'apellidos'>): string {
  return `${p.nombres} ${p.apellidos}`.trim();
}
