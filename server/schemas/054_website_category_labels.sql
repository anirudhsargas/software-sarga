CREATE TABLE IF NOT EXISTS sarga_website_category_labels (
  entity_type ENUM('category', 'subcategory') NOT NULL,
  entity_id INT NOT NULL,
  public_name VARCHAR(150) NOT NULL DEFAULT '',
  public_description TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (entity_type, entity_id)
);
