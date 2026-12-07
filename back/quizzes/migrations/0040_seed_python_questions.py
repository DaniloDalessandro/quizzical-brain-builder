"""
Data migration: insere 100 questões de Python Básico no banco.
Roda uma única vez via manage.py migrate --noinput no startup do container.
"""
from django.db import migrations

QUESTIONS = [
    # Sintaxe básica e tipos (1-10)
    ("Qual é a saída de `print(type(42))`?", [("<class 'int'>", True), ("<class 'float'>", False), ("<class 'str'>", False), ("<class 'number'>", False)]),
    ("Como se declara uma variável do tipo float em Python?", [("x = 3.14", True), ("float x = 3.14", False), ("var x = 3.14", False), ("x: float = 3,14", False)]),
    ("Qual é o resultado de `10 // 3` em Python?", [("3", True), ("3.33", False), ("4", False), ("1", False)]),
    ("Qual operador é usado para potência em Python?", [("**", True), ("^", False), ("^^", False), ("pow", False)]),
    ("O que representa `None` em Python?", [("A ausência de valor", True), ("O número zero", False), ("Uma string vazia", False), ("Um booleano falso", False)]),
    ("Qual é o resultado de `bool(0)`?", [("False", True), ("True", False), ("None", False), ("0", False)]),
    ("Como se verifica o tipo de uma variável em Python?", [("type(x)", True), ("typeof(x)", False), ("typeOf(x)", False), ("x.type()", False)]),
    ("Qual é a saída de `print(3 == 3.0)`?", [("True", True), ("False", False), ("TypeError", False), ("None", False)]),
    ("Qual é o resultado de `10 % 3`?", [("1", True), ("3", False), ("0", False), ("3.33", False)]),
    ("Qual das opções é um tipo de dado imutável em Python?", [("tuple", True), ("list", False), ("dict", False), ("set", False)]),
    # Strings (11-20)
    ("Como se concatena duas strings em Python?", [("s1 + s2", True), ("s1 & s2", False), ("s1 . s2", False), ("s1 concat s2", False)]),
    ("Qual método retorna a string em maiúsculas?", [(".upper()", True), (".toUpper()", False), (".capitalize()", False), (".toUpperCase()", False)]),
    ("O que faz `'python'.replace('p', 'P')`?", [("Retorna 'Python'", True), ("Altera a string original", False), ("Lança um erro", False), ("Retorna 'PYTHON'", False)]),
    ("Qual é o índice do primeiro caractere de uma string em Python?", [("0", True), ("1", False), ("-1", False), ("Não existe índice", False)]),
    ("Como se obtém o comprimento de uma string `s`?", [("len(s)", True), ("s.length()", False), ("s.size()", False), ("length(s)", False)]),
    ("Qual é a saída de `'hello'[1:3]`?", [("'el'", True), ("'hel'", False), ("'ell'", False), ("'hello'", False)]),
    ("Qual método divide uma string em uma lista?", [(".split()", True), (".join()", False), (".slice()", False), (".divide()", False)]),
    ("O que faz `'  python  '.strip()`?", [("Remove espaços das duas extremidades", True), ("Remove apenas espaços à esquerda", False), ("Remove apenas espaços à direita", False), ("Não faz nada", False)]),
    ("Como se cria uma string multilinha em Python?", [("Usando aspas triplas (\"\"\" ou ''')", True), ("Usando \\n dentro de aspas simples", False), ("Não é possível", False), ("Usando a função multiline()", False)]),
    ("Qual é a saída de `'abc' * 3`?", [("'abcabcabc'", True), ("'abc abc abc'", False), ("Erro", False), ("9", False)]),
    # Listas (21-30)
    ("Como se cria uma lista vazia em Python?", [("lst = []", True), ("lst = {}", False), ("lst = ()", False), ("lst = <>", False)]),
    ("Qual método adiciona um elemento ao final de uma lista?", [(".append()", True), (".add()", False), (".insert()", False), (".push()", False)]),
    ("Como se remove o último elemento de uma lista `lst`?", [("lst.pop()", True), ("lst.remove()", False), ("lst.delete()", False), ("lst.discard()", False)]),
    ("Qual é a saída de `[1, 2, 3][1]`?", [("2", True), ("1", False), ("3", False), ("Erro de índice", False)]),
    ("Como se verifica se `5` está em uma lista `lst`?", [("5 in lst", True), ("lst.has(5)", False), ("lst.contains(5)", False), ("lst.find(5)", False)]),
    ("Qual função ordena uma lista sem modificá-la?", [("sorted(lista)", True), ("lista.sort()", False), ("lista.order()", False), ("sort(lista)", False)]),
    ("Como se cria uma lista com números de 0 a 4?", [("list(range(5))", True), ("list(0..4)", False), ("[0 to 4]", False), ("range[0, 4]", False)]),
    ("O que faz `lst.reverse()`?", [("Inverte a lista original no lugar", True), ("Retorna uma nova lista invertida", False), ("Remove o último elemento", False), ("Ordena a lista em ordem decrescente", False)]),
    ("Qual é a saída de `len([1, [2, 3], 4])`?", [("3", True), ("4", False), ("2", False), ("Erro", False)]),
    ("Como se faz a concatenação de duas listas `a` e `b`?", [("a + b", True), ("a & b", False), ("a.concat(b)", False), ("a.join(b)", False)]),
    # Dicionários e conjuntos (31-40)
    ("Como se acessa o valor de uma chave 'nome' em um dicionário `d`?", [("d['nome']", True), ("d.get['nome']", False), ("d->nome", False), ("d.nome", False)]),
    ("Qual método retorna todas as chaves de um dicionário?", [(".keys()", True), (".getKeys()", False), (".allKeys()", False), (".keySet()", False)]),
    ("Como se cria um conjunto (set) com os elementos 1, 2 e 3?", [("{1, 2, 3}", True), ("[1, 2, 3]", False), ("(1, 2, 3)", False), ("<1, 2, 3>", False)]),
    ("O que acontece se você inserir um elemento duplicado em um set?", [("O elemento é ignorado", True), ("Lança um erro", False), ("O set vira uma lista", False), ("O elemento é adicionado duas vezes", False)]),
    ("Qual método adiciona um par chave-valor a um dicionário existente?", [("d['chave'] = valor", True), ("d.add('chave', valor)", False), ("d.insert('chave', valor)", False), ("d.put('chave', valor)", False)]),
    ("Como se remove uma chave de um dicionário com segurança?", [("d.pop('chave', None)", True), ("d.remove('chave')", False), ("del d['chave']", False), ("d.discard('chave')", False)]),
    ("Qual é a saída de `len({'a': 1, 'b': 2, 'a': 3})`?", [("2", True), ("3", False), ("1", False), ("Erro", False)]),
    ("Qual operação retorna elementos presentes em ambos os conjuntos?", [("Interseção (&)", True), ("União (|)", False), ("Diferença (-)", False), ("Diferença simétrica (^)", False)]),
    ("Como se itera sobre chaves e valores de um dicionário simultaneamente?", [("for k, v in d.items():", True), ("for k, v in d:", False), ("for k: v in d:", False), ("for d.each(k, v):", False)]),
    ("O que faz `d.get('chave', 'padrão')`?", [("Retorna 'padrão' se a chave não existir", True), ("Lança KeyError se a chave não existir", False), ("Insere 'padrão' no dicionário", False), ("Retorna None sempre", False)]),
    # Estruturas de controle (41-50)
    ("Qual é a sintaxe correta de um `if` em Python?", [("if x > 0:", True), ("if (x > 0) {}", False), ("if x > 0 then", False), ("IF x > 0:", False)]),
    ("Como se escreve um loop `for` que percorre uma lista `lst`?", [("for item in lst:", True), ("for (item in lst):", False), ("foreach item in lst:", False), ("for each item of lst:", False)]),
    ("Qual palavra reservada interrompe um loop imediatamente?", [("break", True), ("stop", False), ("exit", False), ("return", False)]),
    ("O que faz `continue` dentro de um loop?", [("Pula para a próxima iteração", True), ("Para o loop", False), ("Reinicia o loop do começo", False), ("Sai da função", False)]),
    ("Qual é a saída de `for i in range(3): print(i)`?", [("0 1 2", True), ("1 2 3", False), ("0 1 2 3", False), ("1 2", False)]),
    ("Como se escreve um `while` que roda enquanto `x < 10`?", [("while x < 10:", True), ("while x < 10 do:", False), ("while (x < 10):", False), ("loop while x < 10:", False)]),
    ("O que é o operador ternário em Python?", [("x if condição else y", True), ("condição ? x : y", False), ("if condição then x else y", False), ("x when condição else y", False)]),
    ("Qual é o bloco executado quando nenhuma exceção ocorre em um try/except?", [("else", True), ("finally", False), ("except", False), ("catch", False)]),
    ("O que faz o bloco `finally` em Python?", [("Executa sempre, com ou sem erro", True), ("Executa apenas em caso de erro", False), ("Executa apenas se não houver erro", False), ("Captura o erro", False)]),
    ("Qual é a saída de `print(1 if True else 0)`?", [("1", True), ("0", False), ("True", False), ("None", False)]),
    # Funções (51-60)
    ("Como se define uma função em Python?", [("def minha_funcao():", True), ("function minha_funcao():", False), ("func minha_funcao():", False), ("define minha_funcao():", False)]),
    ("O que é um parâmetro default em uma função?", [("Um parâmetro com valor pré-definido se não for passado", True), ("Um parâmetro obrigatório", False), ("O primeiro parâmetro da função", False), ("Um parâmetro do tipo string", False)]),
    ("O que retorna uma função sem `return`?", [("None", True), ("0", False), ("''", False), ("Erro", False)]),
    ("O que é `*args` em uma função Python?", [("Permite passar uma quantidade variável de argumentos posicionais", True), ("Um argumento obrigatório chamado args", False), ("Permite passar argumentos nomeados", False), ("É a multiplicação dos argumentos", False)]),
    ("O que é `**kwargs` em uma função Python?", [("Permite passar argumentos nomeados variáveis como dicionário", True), ("Multiplicação de argumentos", False), ("Parâmetros com dois asteriscos", False), ("Um erro de sintaxe", False)]),
    ("O que é uma função lambda em Python?", [("Uma função anônima de uma linha", True), ("Uma função recursiva", False), ("Uma função importada de outro módulo", False), ("Uma função que retorna outra função", False)]),
    ("Qual é a saída de `(lambda x: x * 2)(5)`?", [("10", True), ("5", False), ("25", False), ("Erro", False)]),
    ("O que é escopo de variável em Python?", [("A região do código onde a variável é acessível", True), ("O tipo da variável", False), ("O tamanho da variável", False), ("O nome da variável", False)]),
    ("O que faz a palavra-chave `global` dentro de uma função?", [("Permite modificar uma variável global de dentro da função", True), ("Cria uma nova variável local", False), ("Torna a função global", False), ("Importa módulos globais", False)]),
    ("Qual função aplica uma função a cada elemento de uma lista?", [("map()", True), ("filter()", False), ("apply()", False), ("foreach()", False)]),
    # OOP (61-70)
    ("Como se define uma classe em Python?", [("class MinhaClasse:", True), ("Class MinhaClasse:", False), ("define class MinhaClasse:", False), ("new class MinhaClasse:", False)]),
    ("O que é `self` em um método de classe?", [("Referência à instância atual do objeto", True), ("Uma palavra reservada opcional", False), ("O nome da classe", False), ("Um parâmetro global", False)]),
    ("Qual método é chamado automaticamente ao criar um objeto?", [("__init__()", True), ("__start__()", False), ("__create__()", False), ("__new__()", False)]),
    ("O que é herança em Python?", [("Uma classe filha reutilizar atributos e métodos de uma classe pai", True), ("Copiar código de outra classe manualmente", False), ("Importar uma classe de outro módulo", False), ("Criar métodos privados", False)]),
    ("Como uma classe `Cachorro` herda de `Animal`?", [("class Cachorro(Animal):", True), ("class Cachorro extends Animal:", False), ("class Cachorro inherits Animal:", False), ("class Cachorro -> Animal:", False)]),
    ("O que faz `super().__init__()`?", [("Chama o construtor da classe pai", True), ("Chama o construtor da classe filha", False), ("Cria uma nova instância", False), ("Destrói o objeto atual", False)]),
    ("O que é encapsulamento em Python?", [("Ocultar detalhes internos de implementação", True), ("Herdar de múltiplas classes", False), ("Executar métodos em paralelo", False), ("Criar funções lambda", False)]),
    ("Como se indica um atributo privado por convenção em Python?", [("Prefixando com underscore único (_attr)", True), ("Usando a palavra private", False), ("Usando colchetes: [attr]", False), ("Não é possível em Python", False)]),
    ("O que é polimorfismo?", [("Diferentes classes implementando o mesmo método de formas distintas", True), ("Um objeto ter múltiplos valores", False), ("Uma classe herdar de várias classes ao mesmo tempo", False), ("Converter tipos de dados", False)]),
    ("O que retorna `isinstance(3, int)`?", [("True", True), ("False", False), ("None", False), ("3", False)]),
    # Módulos, exceções, built-ins (71-80)
    ("Como se importa o módulo `math` em Python?", [("import math", True), ("include math", False), ("using math", False), ("require math", False)]),
    ("Como se importa apenas a função `sqrt` do módulo `math`?", [("from math import sqrt", True), ("import sqrt from math", False), ("import math.sqrt", False), ("using math: sqrt", False)]),
    ("O que faz `raise ValueError('mensagem')`?", [("Lança um erro do tipo ValueError", True), ("Captura um erro de valor", False), ("Imprime uma mensagem de erro", False), ("Ignora o erro", False)]),
    ("Qual é a exceção lançada ao acessar um índice inválido de uma lista?", [("IndexError", True), ("KeyError", False), ("ValueError", False), ("TypeError", False)]),
    ("Qual é a exceção lançada ao dividir por zero?", [("ZeroDivisionError", True), ("MathError", False), ("ValueError", False), ("OverflowError", False)]),
    ("O que faz a função `enumerate(lista)`?", [("Retorna pares (índice, valor) de cada elemento", True), ("Conta os elementos da lista", False), ("Ordena a lista com índices", False), ("Converte a lista em dicionário", False)]),
    ("O que faz `zip([1,2], ['a','b'])`?", [("Combina dois iteráveis em pares de tuplas", True), ("Compacta os arquivos", False), ("Concatena os elementos em string", False), ("Retorna o maior entre dois elementos", False)]),
    ("O que retorna `max([3, 1, 4, 1, 5])`?", [("5", True), ("3", False), ("1", False), ("4", False)]),
    ("O que faz `abs(-7)`?", [("Retorna 7", True), ("Retorna -7", False), ("Retorna 0", False), ("Lança um erro", False)]),
    ("O que faz `round(3.567, 2)`?", [("3.57", True), ("3.5", False), ("4.0", False), ("3.56", False)]),
    # Compreensões e generators (81-90)
    ("O que é uma list comprehension em Python?", [("Uma forma concisa de criar listas usando expressão dentro de colchetes", True), ("Uma lista criada com loop for tradicional", False), ("Um tipo especial de lista imutável", False), ("Um método de lista", False)]),
    ("Qual é a saída de `[x**2 for x in range(4)]`?", [("[0, 1, 4, 9]", True), ("[1, 4, 9, 16]", False), ("[0, 1, 2, 3]", False), ("[1, 2, 3, 4]", False)]),
    ("Como se filtra apenas os pares em uma list comprehension?", [("[x for x in range(10) if x % 2 == 0]", True), ("[x if x % 2 == 0 for x in range(10)]", False), ("[x for x in range(10) where x % 2 == 0]", False), ("[even(x) for x in range(10)]", False)]),
    ("O que é um generator em Python?", [("Uma função que usa yield para retornar valores um a um", True), ("Um tipo de lista especial", False), ("Um módulo para gerar números aleatórios", False), ("Uma forma de criar classes dinamicamente", False)]),
    ("Qual é a diferença entre uma list comprehension e uma generator expression?", [("A generator expression usa () ao invés de [] e gera valores sob demanda", True), ("Não há diferença", False), ("A generator expression é mais lenta", False), ("Generators não podem ser iterados", False)]),
    ("O que faz `yield` em uma função?", [("Pausa a função e retorna um valor, mantendo o estado", True), ("Retorna um valor e encerra a função", False), ("Lança uma exceção", False), ("Importa um módulo externo", False)]),
    ("O que é uma dict comprehension?", [("Uma forma de criar dicionários com expressão {k: v for ...}", True), ("Um dicionário criado com loop for e if", False), ("Um método para copiar dicionários", False), ("Um tipo de dicionário ordenado", False)]),
    ("Qual é a saída de `{x: x*2 for x in range(3)}`?", [("{0: 0, 1: 2, 2: 4}", True), ("{1: 2, 2: 4, 3: 6}", False), ("{0: 0, 1: 1, 2: 2}", False), ("{0: 1, 1: 2, 2: 3}", False)]),
    ("O que é uma set comprehension?", [("Uma forma de criar conjuntos com {expr for item in iterable}", True), ("Não existe em Python", False), ("Uma cópia de um set", False), ("Um método do tipo set", False)]),
    ("Como se converte um generator em uma lista?", [("list(generator)", True), ("generator.toList()", False), ("[generator]", False), ("generator.list()", False)]),
    # Arquivos e tópicos gerais (91-100)
    ("Como se abre um arquivo para leitura em Python?", [("open('arquivo.txt', 'r')", True), ("open('arquivo.txt', 'w')", False), ("open('arquivo.txt', 'a')", False), ("file.open('arquivo.txt')", False)]),
    ("Qual é a forma recomendada de abrir um arquivo em Python?", [("with open('arq.txt') as f:", True), ("f = open('arq.txt'); f.close()", False), ("open_file('arq.txt')", False), ("read('arq.txt')", False)]),
    ("O que faz `f.readlines()`?", [("Lê todas as linhas e retorna uma lista", True), ("Lê apenas a primeira linha", False), ("Lê o arquivo linha por linha de forma lazy", False), ("Retorna o número de linhas", False)]),
    ("Como se escreve no final de um arquivo sem apagá-lo?", [("open('arq.txt', 'a')", True), ("open('arq.txt', 'w')", False), ("open('arq.txt', 'r')", False), ("open('arq.txt', 'x')", False)]),
    ("O que é o módulo `os` em Python?", [("Um módulo para interagir com o sistema operacional", True), ("Um módulo para operações matemáticas", False), ("Um módulo para criar interfaces gráficas", False), ("Um módulo para manipulação de strings", False)]),
    ("O que faz `os.path.exists('arquivo.txt')`?", [("Retorna True se o caminho existir, False caso contrário", True), ("Cria o arquivo se não existir", False), ("Retorna o tamanho do arquivo", False), ("Abre o arquivo para leitura", False)]),
    ("Qual módulo é usado para trabalhar com expressões regulares em Python?", [("re", True), ("regex", False), ("regexp", False), ("match", False)]),
    ("O que faz `sorted([3,1,2], reverse=True)`?", [("[3, 2, 1]", True), ("[1, 2, 3]", False), ("[2, 1, 3]", False), ("Erro", False)]),
    ("O que é um decorator em Python?", [("Uma função que modifica ou envolve outra função", True), ("Uma forma de comentar funções", False), ("Um tipo especial de classe", False), ("Um módulo de design patterns", False)]),
    ("Qual é a saída de `list(map(lambda x: x+1, [1, 2, 3]))`?", [("[2, 3, 4]", True), ("[1, 2, 3]", False), ("[0, 1, 2]", False), ("Erro", False)]),
]


def seed_python_questions(apps, schema_editor):
    Question   = apps.get_model('quizzes', 'Question')
    Option     = apps.get_model('quizzes', 'Option')
    Discipline = apps.get_model('quizzes', 'Discipline')
    QuizNature = apps.get_model('quizzes', 'QuizNature')

    discipline, _ = Discipline.objects.get_or_create(
        slug='python',
        defaults={'name': 'Python', 'is_active': True},
    )
    nature, _ = QuizNature.objects.get_or_create(
        name='Programação',
        defaults={'color': '#3B82F6', 'is_active': True},
    )

    saved = 0
    skipped = 0
    for text, options in QUESTIONS:
        if Question.objects.filter(text__iexact=text.strip()).exists():
            skipped += 1
            continue
        q = Question.objects.create(
            text=text.strip(),
            type='multiple_choice',
            discipline=discipline,
            nature=nature,
            is_active=True,
            points=1,
        )
        for idx, (opt_text, is_correct) in enumerate(options):
            Option.objects.create(
                question=q,
                text=opt_text.strip(),
                is_correct=is_correct,
                order_index=idx,
            )
        saved += 1

    print(f'[seed_python_questions] inseridas={saved} puladas={skipped}')


def reverse_seed(apps, schema_editor):
    # Não remove as questões no rollback — são dados reais
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('quizzes', '0039_alter_banca_options_alter_discipline_options_and_more'),
    ]

    operations = [
        migrations.RunPython(seed_python_questions, reverse_code=reverse_seed),
    ]
