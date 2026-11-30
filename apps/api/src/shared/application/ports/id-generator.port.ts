// Puerto de identificadores: quien necesita un id nuevo lo pide aquí; el formato lo decide el adaptador.

export interface IdGenerator {
  next(): string;
}
