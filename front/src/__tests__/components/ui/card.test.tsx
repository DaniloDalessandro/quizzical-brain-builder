import { render, screen } from '@testing-library/react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter, CardDescription } from '@/components/ui/card';

describe('Card', () => {
  it('renders with base classes', () => {
    const { container } = render(<Card>content</Card>);
    expect(container.firstChild).toHaveClass('rounded-lg', 'border', 'bg-card');
  });

  it('renders children', () => {
    render(<Card>Hello</Card>);
    expect(screen.getByText('Hello')).toBeInTheDocument();
  });

  it('merges custom className', () => {
    const { container } = render(<Card className="my-card">x</Card>);
    expect(container.firstChild).toHaveClass('my-card');
  });
});

describe('CardHeader', () => {
  it('renders header content', () => {
    render(<CardHeader>Header</CardHeader>);
    expect(screen.getByText('Header')).toBeInTheDocument();
  });
});

describe('CardTitle', () => {
  it('renders as h3', () => {
    render(<CardTitle>My Title</CardTitle>);
    expect(screen.getByRole('heading', { name: 'My Title', level: 3 })).toBeInTheDocument();
  });
});

describe('CardDescription', () => {
  it('renders description text', () => {
    render(<CardDescription>A description</CardDescription>);
    expect(screen.getByText('A description')).toBeInTheDocument();
  });
});

describe('CardContent', () => {
  it('renders content', () => {
    render(<CardContent>Body text</CardContent>);
    expect(screen.getByText('Body text')).toBeInTheDocument();
  });
});

describe('CardFooter', () => {
  it('renders footer', () => {
    render(<CardFooter>Footer</CardFooter>);
    expect(screen.getByText('Footer')).toBeInTheDocument();
  });
});

describe('Card composition', () => {
  it('renders full card structure', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Quiz Title</CardTitle>
          <CardDescription>Quiz description</CardDescription>
        </CardHeader>
        <CardContent>10 questions</CardContent>
        <CardFooter>Published</CardFooter>
      </Card>
    );
    expect(screen.getByRole('heading', { name: 'Quiz Title' })).toBeInTheDocument();
    expect(screen.getByText('Quiz description')).toBeInTheDocument();
    expect(screen.getByText('10 questions')).toBeInTheDocument();
    expect(screen.getByText('Published')).toBeInTheDocument();
  });
});
