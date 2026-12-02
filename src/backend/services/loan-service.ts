import Decimal from "decimal.js";
import { Loan, Counterparty, runTransaction } from "@/backend/db";
import { sequelize } from "@/backend/db/sequelize";
import { ensureLoanHistoryPrecision, LoanStageHistory } from "@/backend/db/models/LoanStageHistory";
import { nextEventOrder } from "@/shared/domain/event-order";

const extra = ["pawnNumber","bookNumber","village","nominee","nomineeRelation","paymentMode","interestNote","followUpNote","stage"];

export async function ensureLoanSchema() {
  if (sequelize.getDialect() === "postgres") return;
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS loan_stage_history (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      loanId VARCHAR(191) NOT NULL,
      previousStage VARCHAR(20) NULL,
      newStage VARCHAR(20) NOT NULL,
      actionDetail TEXT NULL,
      actorId VARCHAR(191) NOT NULL,
      sortKey BIGINT NOT NULL DEFAULT 0,
      createdAt DATETIME(3) NOT NULL,
      KEY loan_stage_loan (loanId)
    )
  `);
  await ensureLoanHistoryPrecision();
  const [sortColumn] = await sequelize.query(`SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'loan_stage_history' AND column_name = 'sortKey'`);
  if ((sortColumn as unknown[]).length === 0) await sequelize.query(`ALTER TABLE loan_stage_history ADD COLUMN sortKey BIGINT NOT NULL DEFAULT 0`);
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS loan (
      id VARCHAR(191) NOT NULL PRIMARY KEY,
      loanNumber VARCHAR(100) NOT NULL UNIQUE,
      date DATETIME NOT NULL,
      counterpartyId VARCHAR(191) NOT NULL,
      partyName VARCHAR(191) NOT NULL,
      loanType VARCHAR(80) NULL,
      metalId VARCHAR(191) NULL,
      purityId VARCHAR(191) NULL,
      itemDescription TEXT NULL,
      grossWeight DECIMAL(14,4) NULL,
      touch DECIMAL(12,4) NULL,
      fineWeight DECIMAL(14,4) NULL,
      valuationRate DECIMAL(14,4) NULL,
      loanAmount DECIMAL(16,2) NULL,
      reference VARCHAR(191) NULL,
      notes TEXT NULL,
      pawnNumber VARCHAR(80) NULL,
      bookNumber VARCHAR(80) NULL,
      village VARCHAR(120) NULL,
      nominee VARCHAR(191) NULL,
      nomineeRelation VARCHAR(80) NULL,
      paymentMode VARCHAR(40) NULL,
      interestNote TEXT NULL,
      followUpNote TEXT NULL,
      stage VARCHAR(20) NOT NULL DEFAULT 'OPEN',
      status ENUM('OPEN','CANCELLED') NOT NULL DEFAULT 'OPEN',
      createdById VARCHAR(191) NOT NULL,
      createdAt DATETIME NOT NULL,
      updatedAt DATETIME NOT NULL
    )
  `);
  for (const name of extra) {
    const [rows] = await sequelize.query(`SELECT 1 AS ok FROM information_schema.columns WHERE table_schema = DATABASE() AND LOWER(table_name)='loan' AND LOWER(column_name)=LOWER(:name)`, { replacements: { name } });
    if ((rows as unknown[]).length > 0) continue;
    const ddl = name === "stage" ? "VARCHAR(20) NOT NULL DEFAULT 'OPEN'" : name.endsWith("Note") ? "TEXT NULL" : "VARCHAR(191) NULL";
    await sequelize.query(`ALTER TABLE loan ADD COLUMN ${name} ${ddl}`);
  }
}

export async function createLoan(actorId:string,input:{counterpartyId:string;date:Date;loanType?:string;metalId?:string;purityId?:string;itemDescription?:string;grossWeight?:string;touch?:string;fineWeight?:string;valuationRate?:string;loanAmount?:string;reference?:string;notes?:string;pawnNumber?:string;bookNumber?:string;village?:string;nominee?:string;nomineeRelation?:string;paymentMode?:string;interestNote?:string}) {
  await ensureLoanSchema();
  return runTransaction(async t=>{const party=await Counterparty.findByPk(input.counterpartyId,{transaction:t});if(!party)throw new Error("Party not found"); const number=`LN-${Date.now()}`;const row=await Loan.create({loanNumber:number,date:input.date,counterpartyId:party.id,partyName:party.name,loanType:input.loanType||null,metalId:input.metalId||null,purityId:input.purityId||null,itemDescription:input.itemDescription||null,grossWeight:input.grossWeight?new Decimal(input.grossWeight).toFixed(4):null,touch:input.touch?new Decimal(input.touch).toFixed(4):null,fineWeight:input.fineWeight?new Decimal(input.fineWeight).toFixed(4):null,valuationRate:input.valuationRate?new Decimal(input.valuationRate).toFixed(4):null,loanAmount:input.loanAmount?new Decimal(input.loanAmount).toFixed(2):null,reference:input.reference||null,notes:input.notes||null,pawnNumber:input.pawnNumber||null,bookNumber:input.bookNumber||null,village:input.village||null,nominee:input.nominee||null,nomineeRelation:input.nomineeRelation||null,paymentMode:input.paymentMode||null,interestNote:input.interestNote||null,createdById:actorId},{transaction:t}); await LoanStageHistory.create({loanId:row.id,previousStage:null,newStage:row.stage||"OPEN",actionDetail:"Loan recorded",actorId,sortKey:nextEventOrder()},{transaction:t}); return row;});
}
export async function listLoans(){await ensureLoanSchema();return Loan.findAll({order:[["date","DESC"],["createdAt","DESC"]]});}
export async function listLoanHistory(loanId: string) {
  await ensureLoanSchema();
  await ensureLoanHistoryPrecision();
  return LoanStageHistory.findAll({ where: { loanId }, order: [["sortKey", "ASC"], ["createdAt", "ASC"]] });
}
export async function updateLoanStage(actorId: string, id: string, stage: "OPEN" | "RETURNED" | "TRANSFERRED" | "FOLLOW_UP", followUpNote?: string) {
  await ensureLoanSchema();
  return runTransaction(async (t) => {
    const row = await Loan.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row || row.status !== "OPEN") throw new Error("Open loan not found");
    const previous = row.stage || "OPEN";
    if (previous === stage && !followUpNote?.trim()) throw new Error("The loan is already at that stage.");
    await LoanStageHistory.create({ loanId: row.id, previousStage: previous, newStage: stage, actionDetail: followUpNote?.trim() || null, actorId, sortKey: nextEventOrder() }, { transaction: t });
    row.stage = stage;
    if (followUpNote?.trim()) row.followUpNote = followUpNote.trim();
    await row.save({ transaction: t });
    return row;
  });
}
