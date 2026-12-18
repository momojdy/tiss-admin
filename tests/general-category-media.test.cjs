const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=p=>fs.readFileSync(p,'utf8');
test('category management previews and edits shared bounded thumbnail data through authorized RPCs',()=>{
 const screen=source('src/features/admin/screens/general/general-category-admin.tsx'),image=source('src/features/admin/screens/general/general-category-image.ts');
 assert.match(screen,/hasServerPermission\(permission,'manage'\)/);
 assert.match(screen,/Edit thumbnail/);assert.match(screen,/Choose from Photos/);assert.match(screen,/Choose from Files/);
 assert.match(screen,/wantiss_general_admin_save_category_thumbnail/);
 assert.match(screen,/p_expected_revision:node.revision/);assert.match(screen,/p_reason:reason/);
 assert.match(screen,/saveImage\(node,null\)/);assert.match(screen,/wantiss_general_category_thumbnails/);
 assert.match(image,/resize\(\{width:256,height:256\}\)/);assert.match(image,/SaveFormat.JPEG/);assert.match(image,/length<=87384/);
});
test('classification health and paginated work queue are separated from publication and category edits',()=>{
 const screen=source('src/features/admin/screens/general/general-category-admin.tsx');
 assert.match(screen,/wantiss_general_admin_category_health/);
 assert.match(screen,/wantiss_general_admin_category_work/);assert.match(screen,/p_offset:workPage\*30/);
 assert.doesNotMatch(screen,/wantiss_general_publish|wantiss_general_begin_checkout/);
});
