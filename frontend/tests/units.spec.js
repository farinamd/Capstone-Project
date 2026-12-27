import { test, expect } from '@playwright/test';

const dataKey='patawi2.demo.business.v3';
const state=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),dataKey);
const login=async(page,username)=>{
  await page.goto('/#/login');
  await page.getByLabel('Nama pengguna',{exact:true}).fill(username);
  await page.getByLabel('Kata sandi',{exact:true}).fill('patawi123');
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:'Dashboard',exact:true})).toBeVisible();
};
const logout=async page=>{
  await page.locator('#logout').click();
  await page.getByRole('button',{name:'Ya, keluar',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Masuk',exact:true})).toBeVisible();
};

test('satuan alternatif dikonversi pada permintaan, pemakaian, penerimaan, dan penyesuaian',async({page})=>{
  await login(page,'gudang');
  await page.goto('/#/materials');
  await page.getByRole('button',{name:'Tambah bahan',exact:true}).click();
  const materialDialog=page.getByRole('dialog');
  await materialDialog.getByLabel('Nama bahan',{exact:true}).fill('Gula satuan demo');
  await materialDialog.getByLabel('Gudang',{exact:true}).selectOption('bar');
  await materialDialog.locator('select[name="category"]').selectOption('Pemanis');
  await materialDialog.getByLabel('Satuan dasar',{exact:true}).fill('pack');
  await materialDialog.getByLabel('Batas minimum',{exact:true}).fill('0');
  await materialDialog.getByLabel('Jumlah awal',{exact:true}).fill('24');
  await materialDialog.getByRole('button',{name:'Tambah satuan',exact:true}).click();
  await materialDialog.getByLabel('Nama satuan alternatif',{exact:true}).fill('karton');
  await materialDialog.getByLabel('Faktor ke pack',{exact:true}).fill('12');
  await page.getByRole('button',{name:'Simpan bahan',exact:true}).click();
  await expect(page.locator('#material-results')).toContainText('24 pack (2 karton)');
  const material=(await state(page)).materials.find(row=>row.name==='Gula satuan demo');

  await logout(page);
  await login(page,'produksi');
  await page.goto('/#/usages');
  await page.locator('#materialId').selectOption(material.id);
  await page.locator('#unit').selectOption('karton');
  await page.locator('#qty').fill('0.125');
  await expect(page.locator('#usage-conversion')).toContainText('0,125 karton = 1,5 pack');
  await page.getByRole('button',{name:'Simpan pemakaian',exact:true}).click();
  await expect(page.locator('#toasts')).toContainText('Pemakaian');
  let data=await state(page);
  expect(data.usages.at(-1)).toMatchObject({materialId:material.id,qty:1.5,unit:'pack',inputQty:0.125,inputUnit:'karton',inputFactor:12});
  expect(data.ledger.find(row=>row.ref===data.usages.at(-1).id)).toMatchObject({change:-1.5,unit:'pack'});

  await page.goto('/#/requests');
  await page.locator('#materialId').selectOption(material.id);
  await page.locator('#unit').selectOption('karton');
  await page.locator('#qty').fill('0.5');
  await expect(page.locator('#request-conversion')).toContainText('0,5 karton = 6 pack');
  await page.getByRole('button',{name:'Tambah ke daftar',exact:true}).click();
  await expect(page.locator('#draft-items')).toContainText('0,5 karton = 6 pack');
  await page.getByRole('button',{name:'Kirim permintaan',exact:true}).click();
  await expect(page.locator('#toasts')).toContainText('Permintaan terkirim');
  const request=(await state(page)).requests.at(-1);
  expect(request.items[0]).toMatchObject({materialId:material.id,qty:6,unit:'pack',inputQty:0.5,inputUnit:'karton',inputFactor:12});

  await logout(page);
  await login(page,'owner');
  await page.goto(`/#/approvals?request=${request.id}`);
  await page.getByRole('button',{name:'Setujui permintaan',exact:true}).click();
  await page.getByRole('button',{name:'Ya, setujui',exact:true}).click();
  await expect(page.locator('#toasts')).toContainText('berhasil disetujui');

  await logout(page);
  await login(page,'gudang');
  await page.goto('/#/receipts');
  await page.locator('#requestId').selectOption(request.id);
  await page.locator(`#unit-${material.id}`).selectOption('karton');
  await page.locator(`#qty-${material.id}`).fill('0.5');
  await expect(page.locator(`#receipt-conversion-${material.id}`)).toContainText('0,5 karton = 6 pack');
  await page.getByRole('button',{name:'Simpan penerimaan',exact:true}).click();
  await expect(page.locator('#toasts')).toContainText('Penerimaan');
  data=await state(page);
  expect(data.receipts.at(-1).items[0]).toMatchObject({materialId:material.id,qty:6,unit:'pack',inputQty:0.5,inputUnit:'karton',inputFactor:12});

  await page.goto('/#/adjustments');
  await page.locator('#materialId').selectOption(material.id);
  await page.locator('#unit').selectOption('karton');
  await page.locator('#physical').fill('2.5');
  await page.locator('#note').fill('Hitung dalam karton');
  await expect(page.locator('#adjustment-conversion')).toContainText('2,5 karton = 30 pack');
  await page.getByRole('button',{name:'Simpan penyesuaian',exact:true}).click();
  await page.getByRole('button',{name:'Ya, simpan',exact:true}).click();
  await expect(page.locator('#toasts')).toContainText('Penyesuaian');
  data=await state(page);
  expect(data.adjustments.at(-1)).toMatchObject({materialId:material.id,physical:30,unit:'pack',inputQty:2.5,inputUnit:'karton',inputFactor:12});
  expect(data.ledger.filter(row=>row.materialId===material.id).map(row=>row.unit)).toEqual(['pack','pack','pack','pack']);
});
