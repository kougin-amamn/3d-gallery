import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, EXTMeshGPUInstancing, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
await MeshoptEncoder.ready; const io = new NodeIO().registerExtensions([EXTMeshoptCompression, EXTMeshGPUInstancing, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const d = await io.read(process.argv[2]); d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(process.argv[3], d);
