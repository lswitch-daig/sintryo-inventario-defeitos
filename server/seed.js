import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { INITIAL_MACHINES } from './data.js';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const seedPassword = process.env.SEED_TEST_USER_PASSWORD;

if (
  !supabaseUrl ||
  !serviceRoleKey ||
  !seedPassword ||
  supabaseUrl.includes('seu-projeto.supabase.co')
) {
  console.error(
    'Erro: defina SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e SEED_TEST_USER_PASSWORD no arquivo .env antes de rodar o seed.'
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

async function main() {
  console.log('Criando usuário de teste inventario@sintryo.com...');
  const { error: userError } = await supabase.auth.admin.createUser({
    email: 'inventario@sintryo.com',
    password: seedPassword,
    email_confirm: true,
    user_metadata: {
      name: 'Operador Inventário Sintryo',
      role: 'gestor_defeitos',
    },
  });

  if (userError && !userError.message.toLowerCase().includes('already')) {
    console.error('Erro ao criar usuário:', userError.message);
  } else {
    console.log('Usuário inventario@sintryo.com pronto.');
  }

  console.log('Inserindo máquinas com defeito de exemplo...');
  const rows = INITIAL_MACHINES.map(({ id: _id, ...rest }) => rest);
  const { error: insertError } = await supabase
    .from('defective_machines')
    .upsert(rows, { onConflict: 'asset_tag' });

  if (insertError) {
    console.error('Erro ao inserir máquinas:', insertError.message);
    process.exit(1);
  }

  console.log('Seed concluído com sucesso!');
}

main();
