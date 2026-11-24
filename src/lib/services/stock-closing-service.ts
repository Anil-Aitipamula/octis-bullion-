import Decimal from "decimal.js";
import { StockClosing, runTransaction } from "@/lib/db";
import { getCurrentStock } from "./stock-service";
export async function recordStockClosing(actorId:string,input:{closingDate:string;metalId:string;purityId:string;physicalWeight:string;notes?:string}){const expected=await getCurrentStock(input.metalId,input.purityId);const physical=new Decimal(input.physicalWeight);if(physical.lt(0))throw new Error("Physical weight cannot be negative");return runTransaction(t=>StockClosing.create({closingDate:new Date(input.closingDate),metalId:input.metalId,purityId:input.purityId,expectedWeight:expected.toFixed(4),physicalWeight:physical.toFixed(4),differenceWeight:physical.minus(expected).toFixed(4),notes:input.notes||null,createdById:actorId},{transaction:t}));}
export async function listStockClosings(){return StockClosing.findAll({order:[["closingDate","DESC"],["createdAt","DESC"]]});}
