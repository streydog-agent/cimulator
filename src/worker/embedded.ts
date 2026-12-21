import Interpreter from './interpreter.worker.ts?worker&inline'
import Preprocessor from './preprocess.worker.ts?worker&inline'

export const interpreterWorker = () => new Interpreter()
export const preprocessWorker = () => new Preprocessor()
