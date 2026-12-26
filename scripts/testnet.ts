// Helpers shared by the scripts that send transactions to testnet.

import { Keypair, Networks, contract, rpc } from "@stellar/stellar-sdk";

const RPC_URL = "https://soroban-testnet.stellar.org";
export const EXPLORER = "https://stellar.expert/explorer/testnet";

export type Tx<T> = Promise<contract.AssembledTransaction<T>>;

export const hex = (hash: string) => Uint8Array.from(Buffer.from(hash, "hex"));

export const server = new rpc.Server(RPC_URL);

export function connect<T>(contractId: string, signer: Keypair): Promise<contract.Client & T> {
  return contract.Client.from<T>({
    contractId,
    ...signedBy(signer),
  });
}

/** Client options for transactions paid and signed by `signer`. */
export function signedBy(signer: Keypair) {
  return {
    rpcUrl: RPC_URL,
    networkPassphrase: Networks.TESTNET as string,
    publicKey: signer.publicKey(),
    ...contract.basicNodeSigner(signer, Networks.TESTNET),
  };
}

/** Sign, send, wait for the ledger, and print the link of the transaction. */
export async function send<T>(label: string, pending: Tx<T>): Promise<T> {
  const sent = await (await pending).signAndSend();
  const status = sent.getTransactionResponse?.status;
  if (status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`${label}: transaction ended as ${status}`);
  }
  console.log(`  ok  ${label}\n      ${EXPLORER}/tx/${sent.sendTransactionResponse?.hash}`);
  return sent.result;
}
