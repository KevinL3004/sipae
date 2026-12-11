import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, AfterLoad,
  CreateDateColumn, UpdateDateColumn
} from 'typeorm';
import { Persona, nombreDe } from '../personas/persona.entity.js';

export enum RolUsuario {
  TECNICO    = 'tecnico_mineduc',
  DIRECTOR   = 'director',
  DOCENTE    = 'docente_encargado',
  SECRETARIA = 'secretaria_opf',
  SUPERVISOR = 'supervisor',
}

@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true, length: 60 })
  username: string;

  @Column({ name: 'password_hash', select: false })
  passwordHash: string;

  // Cada usuario pertenece a una sola persona; una persona puede tener varios usuarios.
  @Column({ name: 'persona_id', type: 'uuid' })
  personaId: string;

  @ManyToOne(() => Persona, p => p.usuarios, { eager: true, nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'persona_id' })
  persona: Persona;

  // Nombre para mostrar, tomado de la persona. No es columna.
  nombreCompleto: string;

  // Correo para recuperar la contraseña (puede ser distinto al de contacto de la persona).
  @Column({ type: 'varchar', nullable: true, unique: true, length: 150 })
  correo: string | null;

  @Column({ type: 'enum', enum: RolUsuario })
  rol: RolUsuario;

  @Column({ default: true })
  activo: boolean;

  // Si recibe por correo el resumen diario de avisos. Cada quien lo cambia en Avisos.
  @Column({ name: 'avisos_correo', default: true })
  avisosCorreo: boolean;

  @Column({ name: 'ultimo_acceso', nullable: true, type: 'timestamptz' })
  ultimoAcceso: Date;


  @Column({ name: 'reset_token_hash', nullable: true, select: false })
  resetTokenHash: string;

  @Column({ name: 'reset_token_expira', nullable: true, type: 'timestamptz', select: false })
  resetTokenExpira: Date;

  @CreateDateColumn({ name: 'creado_en', type: 'timestamptz' })
  creadoEn: Date;

  @UpdateDateColumn({ name: 'actualizado_en', type: 'timestamptz' })
  actualizadoEn: Date;

  @AfterLoad()
  ponerNombre() {
    if (this.persona) this.nombreCompleto = nombreDe(this.persona);
  }
}