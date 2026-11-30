// Puerto del reloj: los casos de uso piden la hora por aquí para que las pruebas la fijen.

export interface Clock {
  now(): Date;
}
