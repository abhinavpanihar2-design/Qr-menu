CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  phone text,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'owner' CHECK (role IN ('owner','kitchen')),
  restaurant_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));

CREATE TABLE password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used boolean NOT NULL DEFAULT false
);

CREATE TABLE restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  logo_url text,
  cover_url text,
  description text,
  phone text,
  address text,
  city text,
  category text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD CONSTRAINT users_restaurant_fk FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE SET NULL;

CREATE TABLE restaurant_settings (
  restaurant_id uuid PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'INR',
  currency_symbol text NOT NULL DEFAULT '₹',
  tax_enabled boolean NOT NULL DEFAULT false,
  tax_name text NOT NULL DEFAULT 'GST',
  tax_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_percent >= 0 AND tax_percent <= 100),
  opening_hours jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('monthly','quarterly')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR',
  razorpay_order_id text NOT NULL UNIQUE,
  razorpay_payment_id text,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','failed')),
  failure_reason text,
  dev_mode boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX payments_user_idx ON payments(user_id, created_at DESC);

CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id),
  plan text NOT NULL CHECK (plan IN ('monthly','quarterly')),
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > starts_at)
);
CREATE INDEX subscriptions_user_idx ON subscriptions(user_id, expires_at DESC);

CREATE TABLE branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  address text,
  UNIQUE (restaurant_id, name)
);

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  UNIQUE (restaurant_id, name)
);

CREATE TABLE menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id uuid REFERENCES categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  base_price numeric(10,2) NOT NULL CHECK (base_price >= 0),
  image_url text,
  original_image_url text,
  is_veg boolean NOT NULL DEFAULT true,
  prep_time_minutes int NOT NULL DEFAULT 15 CHECK (prep_time_minutes >= 0),
  available boolean NOT NULL DEFAULT true,
  display_mode text NOT NULL DEFAULT 'image' CHECK (display_mode IN ('image','3d')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX menu_items_rest_idx ON menu_items(restaurant_id, category_id);

CREATE TABLE ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  price numeric(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  image_url text,
  available boolean NOT NULL DEFAULT true,
  default_included boolean NOT NULL DEFAULT true,
  UNIQUE (restaurant_id, name)
);

CREATE TABLE food_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id uuid NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('base','extra')),
  extra_price numeric(10,2) NOT NULL DEFAULT 0 CHECK (extra_price >= 0),
  sort_order int NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  removable boolean NOT NULL DEFAULT true
);
CREATE INDEX food_ingredients_item_idx ON food_ingredients(menu_item_id, sort_order);

CREATE TABLE food_models (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  menu_item_id uuid NOT NULL UNIQUE REFERENCES menu_items(id) ON DELETE CASCADE,
  model_type text NOT NULL CHECK (model_type IN ('procedural','glb')),
  procedural_kind text,
  glb_url text,
  config jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE model_mesh_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  food_model_id uuid NOT NULL REFERENCES food_models(id) ON DELETE CASCADE,
  food_ingredient_id uuid NOT NULL REFERENCES food_ingredients(id) ON DELETE CASCADE,
  mesh_name text NOT NULL,
  UNIQUE (food_model_id, food_ingredient_id, mesh_name)
);

CREATE TABLE dining_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  table_number text NOT NULL,
  seats int,
  UNIQUE (restaurant_id, branch_id, table_number)
);
CREATE UNIQUE INDEX dining_tables_nobranch_uq ON dining_tables(restaurant_id, table_number) WHERE branch_id IS NULL;

CREATE TABLE qr_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id uuid NOT NULL UNIQUE REFERENCES dining_tables(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, phone)
);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  table_id uuid REFERENCES dining_tables(id) ON DELETE SET NULL,
  table_label text NOT NULL,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  seq int NOT NULL,
  order_number text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','accepted','preparing','ready','completed','cancelled')),
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method = 'cash'),
  subtotal numeric(10,2) NOT NULL,
  tax numeric(10,2) NOT NULL DEFAULT 0,
  total numeric(10,2) NOT NULL,
  note text,
  public_token text NOT NULL DEFAULT encode(gen_random_bytes(12),'hex'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, seq)
);
CREATE INDEX orders_rest_status_idx ON orders(restaurant_id, status, created_at DESC);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id uuid REFERENCES menu_items(id) ON DELETE SET NULL,
  name text NOT NULL,
  quantity int NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  unit_price numeric(10,2) NOT NULL,
  line_total numeric(10,2) NOT NULL,
  instructions text
);
CREATE INDEX order_items_order_idx ON order_items(order_id);

CREATE TABLE order_customizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_item_id uuid NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  food_ingredient_id uuid REFERENCES food_ingredients(id) ON DELETE SET NULL,
  ingredient_name text NOT NULL,
  action text NOT NULL CHECK (action IN ('removed','extra')),
  price numeric(10,2) NOT NULL DEFAULT 0
);

-- Kitchen staff accounts live in users (role = 'kitchen'); this table holds their profile.
CREATE TABLE staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'kitchen'
);
